import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Get,
  Injectable,
  Module,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Req,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import {
  ErStatus,
  NfcCardStatus,
  NotifType,
  Role,
  RxStatus,
  SampleStatus,
} from '@prisma/client';
import type { Request } from 'express';
import { createHmac, randomBytes } from 'crypto';
import {
  IsBoolean,
  IsEnum,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
} from 'class-validator';
import { env } from '../config/env';
import { PrismaService } from '../prisma/prisma.service';
import { CryptoModule, CryptoService } from '../common/crypto.service';
import { PrismaModule } from '../prisma/prisma.module';
import { Audit, AuthUser, CurrentUser, Public, Roles } from '../common/decorators';
import { NotificationsModule, NotificationsService } from '../notifications/notifications.module';

// --- DTOs ---
export class PrintCardDto {
  @IsUUID()
  patientId: string;
}

export class RevokeCardDto {
  @IsEnum(['LOST', 'STOLEN', 'DAMAGED', 'REPLACED'])
  revokeReason: string;
}

export class VerifyCardDto {
  @IsString()
  @MinLength(6)
  @MaxLength(128)
  token: string;

  @IsOptional()
  @IsString()
  @MaxLength(24)
  uid?: string;
}

export class PrepareHardwareCardDto {
  @IsUUID()
  patientId: string;

  @IsString()
  @MinLength(8)
  @MaxLength(24)
  uid: string;

  @IsEnum(['MIFARE_1K', 'MIFARE_UL'])
  cardType: 'MIFARE_1K' | 'MIFARE_UL';

  @IsOptional()
  @IsBoolean()
  replaceExisting?: boolean;
}

export class ConfirmHardwareCardDto {
  @IsUUID()
  cardId: string;

  @IsString()
  @MinLength(8)
  @MaxLength(24)
  uid: string;

  @IsBoolean()
  verified: boolean;

  @IsOptional()
  @IsBoolean()
  locked?: boolean;
}

export class CardUidDto {
  @IsString()
  @MinLength(8)
  @MaxLength(24)
  uid: string;
}

export class ScanHardwareCardDto {
  @IsString()
  @MinLength(8)
  @MaxLength(24)
  uid: string;

  @IsString()
  @MinLength(64)
  @MaxLength(64)
  token: string;

  @IsOptional()
  @IsString()
  @MaxLength(24)
  cardType?: string;
}

// --- Service ---
@Injectable()
export class NfcCardsService {
  constructor(
    private prisma: PrismaService,
    private crypto: CryptoService,
    private notifs: NotificationsService,
  ) {}

  private normalizeUid(raw: string): string {
    const clean = raw.replace(/[\s:-]+/g, '').toUpperCase();
    if (!/^[0-9A-F]{8,20}$/.test(clean)) {
      throw new BadRequestException('INVALID_CARD_UID');
    }
    return clean;
  }

  private normalizeTokenHex(raw: string): string {
    const clean = raw.trim().toUpperCase();
    if (!/^[0-9A-F]{64}$/.test(clean)) {
      throw new BadRequestException('INVALID_CARD_TOKEN');
    }
    return clean;
  }

  private hashUid(cleanUid: string): string {
    return this.crypto.blindIndex(`NFC_UID:${cleanUid}`);
  }

  /** Per-card diversified 6-byte Read-Only Key A for MIFARE Classic Sector 1. */
  private deriveKeyA(cleanUid: string): string {
    return createHmac('sha256', env.BLIND_INDEX_KEY)
      .update(`MNIS_NFC_KEYA_V1:${cleanUid}`)
      .digest('hex')
      .slice(0, 12)
      .toUpperCase();
  }

  /** Per-card diversified 6-byte Admin Write Key B for MIFARE Classic Sector 1 (Reception/Admin only). */
  private deriveKeyB(cleanUid: string): string {
    return createHmac('sha256', env.RX_SIGNING_KEY)
      .update(`MNIS_NFC_KEYB_V1:${cleanUid}`)
      .digest('hex')
      .slice(0, 12)
      .toUpperCase();
  }

  private async logSecurityEvent(
    resourceType: string,
    patientId: string | null,
    statusCode: number,
    ip?: string,
    userId?: string,
    role?: Role,
  ) {
    await this.prisma.auditLog
      .create({
        data: {
          userId: userId ?? null,
          role: role ?? null,
          method: 'POST',
          path: '/v1/nfc-cards/scan',
          resourceType,
          resourceId: patientId,
          statusCode,
          ip: ip ?? null,
        },
      })
      .catch(() => undefined);
  }

  async print(patientId: string, receptionistId: string) {
    const activeCard = await this.prisma.nfcCard.findFirst({
      where: { patientId, status: NfcCardStatus.ACTIVE },
    });
    if (activeCard) {
      throw new ConflictException('CARD_ALREADY_ACTIVE');
    }

    const rawToken = randomBytes(32).toString('hex').toUpperCase();
    const tokenHash = this.crypto.sha256(rawToken);

    const card = await this.prisma.nfcCard.create({
      data: {
        patientId,
        tokenHash,
        status: NfcCardStatus.ACTIVE,
        printedById: receptionistId,
      },
    });

    return { cardId: card.id, token: rawToken };
  }

  async prepareHardwareCard(dto: PrepareHardwareCardDto, staffId: string) {
    const cleanUid = this.normalizeUid(dto.uid);
    const uidHash = this.hashUid(cleanUid);

    const patient = await this.prisma.patient.findUnique({
      where: { id: dto.patientId },
      select: { id: true },
    });
    if (!patient) {
      throw new NotFoundException('PATIENT_NOT_FOUND');
    }

    const uidBoundElsewhere = await this.prisma.nfcCard.findFirst({
      where: {
        uidHash,
        status: NfcCardStatus.ACTIVE,
        patientId: { not: dto.patientId },
      },
      select: { id: true },
    });
    if (uidBoundElsewhere) {
      throw new ConflictException('PHYSICAL_CARD_ALREADY_BOUND');
    }

    const activeCard = await this.prisma.nfcCard.findFirst({
      where: { patientId: dto.patientId, status: NfcCardStatus.ACTIVE },
      select: { id: true },
    });
    if (activeCard && !dto.replaceExisting) {
      throw new ConflictException('CARD_ALREADY_ACTIVE');
    }

    await this.prisma.nfcCard.deleteMany({
      where: {
        status: NfcCardStatus.PENDING,
        OR: [{ patientId: dto.patientId }, { uidHash }],
      },
    });

    const rawToken = randomBytes(32).toString('hex').toUpperCase();
    const tokenHash = this.crypto.sha256(rawToken);
    const keyVersion = dto.cardType === 'MIFARE_1K' ? 1 : 0;

    const card = await this.prisma.nfcCard.create({
      data: {
        patientId: dto.patientId,
        tokenHash,
        uidHash,
        cardType: dto.cardType,
        keyVersion,
        status: NfcCardStatus.PENDING,
        printedById: staffId,
      },
    });

    return {
      cardId: card.id,
      uid: cleanUid,
      cardType: dto.cardType,
      token: rawToken,
      keyVersion,
      ...(keyVersion === 1
        ? {
            keyA: this.deriveKeyA(cleanUid),
            keyB: this.deriveKeyB(cleanUid),
          }
        : {}),
    };
  }

  async confirmHardwareCard(dto: ConfirmHardwareCardDto, staffId: string) {
    if (!dto.verified) {
      throw new BadRequestException('CARD_READBACK_NOT_VERIFIED');
    }
    const cleanUid = this.normalizeUid(dto.uid);
    const uidHash = this.hashUid(cleanUid);

    const pending = await this.prisma.nfcCard.findUnique({
      where: { id: dto.cardId },
    });
    if (!pending || pending.status !== NfcCardStatus.PENDING) {
      throw new NotFoundException('PENDING_CARD_NOT_FOUND');
    }
    if (pending.uidHash !== uidHash) {
      throw new ConflictException('CARD_UID_MISMATCH');
    }

    const effectiveKeyVersion =
      pending.cardType === 'MIFARE_1K' && dto.locked ? 1 : 0;

    const activated = await this.prisma.$transaction(async (tx) => {
      await tx.nfcCard.updateMany({
        where: {
          patientId: pending.patientId,
          status: NfcCardStatus.ACTIVE,
          id: { not: pending.id },
        },
        data: {
          status: NfcCardStatus.REPLACED,
          revokedById: staffId,
          revokedAt: new Date(),
          revokeReason: 'REPLACED',
        },
      });

      return tx.nfcCard.update({
        where: { id: pending.id },
        data: {
          status: NfcCardStatus.ACTIVE,
          keyVersion: effectiveKeyVersion,
          printedAt: new Date(),
          printedById: staffId,
        },
      });
    });

    const citizenUser = await this.prisma.user.findUnique({
      where: { patientId: pending.patientId },
      select: { id: true },
    });
    if (citizenUser) {
      await this.notifs
        .sendToUser(
          citizenUser.id,
          NotifType.GENERAL,
          'Smart NFC Medical Card Activated',
          'تم تفعيل بطاقتك الطبية الذكية (NFC) بنجاح',
          'Your physical MNIS NFC card has been cryptographically bound, locked, and activated.',
          'تم إصدار وقفل بطاقتك الطبية الذكية وربطها برقم الشريحة الفريد الخاص بك بنجاح.',
          {
            cardId: activated.id,
            cardType: activated.cardType,
            keyVersion: activated.keyVersion,
          },
        )
        .catch(() => undefined);
    }

    return {
      cardId: activated.id,
      status: activated.status,
      patientId: activated.patientId,
      cardType: activated.cardType,
      keyVersion: activated.keyVersion,
      printedAt: activated.printedAt,
    };
  }

  /** Returns Read-Only Key A for an active locked card (never Key B). */
  async getReadKeyForUid(rawUid: string) {
    const cleanUid = this.normalizeUid(rawUid);
    const uidHash = this.hashUid(cleanUid);

    const card = await this.prisma.nfcCard.findFirst({
      where: { uidHash, status: NfcCardStatus.ACTIVE },
      select: { keyVersion: true, cardType: true },
    });

    if (card && card.keyVersion >= 1) {
      return {
        keyVersion: card.keyVersion,
        cardType: card.cardType,
        keyA: this.deriveKeyA(cleanUid),
      };
    }

    return {
      keyVersion: 0,
      cardType: card?.cardType ?? null,
      keyA: null,
    };
  }

  /** Returns Admin Key B for Reception/Admin card reset (never exposed to clinicians/public). */
  async getUnlockKeyForUid(rawUid: string) {
    const cleanUid = this.normalizeUid(rawUid);
    return {
      uid: cleanUid,
      keyB: this.deriveKeyB(cleanUid),
    };
  }

  async scanHardwareCard(
    dto: ScanHardwareCardDto,
    staff: AuthUser,
    ip?: string,
  ) {
    const cleanUid = this.normalizeUid(dto.uid);
    const cleanToken = this.normalizeTokenHex(dto.token);
    const uidHash = this.hashUid(cleanUid);
    const tokenHash = this.crypto.sha256(cleanToken);

    const card = await this.prisma.nfcCard.findUnique({
      where: { tokenHash },
      include: { patient: true },
    });

    if (!card || card.status !== NfcCardStatus.ACTIVE) {
      await this.logSecurityEvent(
        'NFC_SCAN_INVALID',
        card?.patientId ?? null,
        404,
        ip,
        staff.id,
        staff.role,
      );
      throw new NotFoundException('CARD_INVALID_OR_REVOKED');
    }

    if (card.uidHash && card.uidHash !== uidHash) {
      await this.logSecurityEvent(
        'NFC_CLONE_ATTEMPT',
        card.patientId,
        403,
        ip,
        staff.id,
        staff.role,
      );
      throw new NotFoundException('CARD_UID_MISMATCH_OR_CLONED');
    }

    const staffMeta = await this.prisma.user.findUnique({
      where: { id: staff.id },
      select: {
        specialityEn: true,
        facilityEn: true,
        facilityAr: true,
        fullNameEn: true,
        fullNameAr: true,
      },
    });

    const p = card.patient;
    const specUpper = (staffMeta?.specialityEn ?? '').toUpperCase();
    const isRadiology =
      staff.role === Role.LAB_TECH && specUpper.startsWith('RADIOLOGY');

    let route = `/reception/citizens?q=${encodeURIComponent(p.mti)}`;
    let portalScope: string = staff.role;
    let roleSummary: Record<string, unknown> = {};

    if (staff.role === Role.DOCTOR) {
      route = `/doctor/consultation?patientId=${encodeURIComponent(p.id)}`;
      const [rxCount, visitCount, labCount] = await Promise.all([
        this.prisma.prescription.count({ where: { patientId: p.id } }),
        this.prisma.visit.count({ where: { patientId: p.id } }),
        this.prisma.labSample.count({ where: { patientId: p.id } }),
      ]);
      roleSummary = {
        bloodType: p.bloodType,
        allergies: p.allergies,
        chronicConditions: p.chronicConditions,
        insuranceActive: p.insuranceActive,
        counts: { rxCount, visitCount, labCount },
      };
    } else if (staff.role === Role.PHARMACIST) {
      route = `/pharmacy/rx-verification?patientId=${encodeURIComponent(p.id)}`;
      const activePrescriptions = await this.prisma.prescription.findMany({
        where: {
          patientId: p.id,
          status: { in: [RxStatus.SIGNED, RxStatus.VERIFIED] },
        },
        orderBy: { createdAt: 'desc' },
        take: 10,
        include: { items: true },
      });
      roleSummary = {
        allergies: p.allergies,
        insuranceActive: p.insuranceActive,
        activePrescriptionsCount: activePrescriptions.length,
        activePrescriptions: activePrescriptions.map((r) => ({
          id: r.id,
          code: r.code,
          status: r.status,
          diagnosisEn: r.diagnosisEn,
          diagnosisAr: r.diagnosisAr,
          isChronic: r.isChronic,
          createdAt: r.createdAt,
          items: r.items,
        })),
      };
    } else if (staff.role === Role.HOSPITAL_STAFF) {
      route = `/hospital/er-triage?patientId=${encodeURIComponent(p.id)}`;
      const openErCases = await this.prisma.erCase.findMany({
        where: {
          patientId: p.id,
          status: {
            in: [
              ErStatus.TRIAGE,
              ErStatus.IN_TREATMENT,
              ErStatus.AWAITING_BED,
              ErStatus.ADMITTED,
            ],
          },
        },
        orderBy: { arrivedAt: 'desc' },
        take: 5,
      });
      roleSummary = {
        bloodType: p.bloodType,
        allergies: p.allergies,
        chronicConditions: p.chronicConditions,
        organDonor: p.organDonor,
        insuranceActive: p.insuranceActive,
        openErCasesCount: openErCases.length,
        openErCases,
      };
    } else if (staff.role === Role.LAB_TECH) {
      if (isRadiology) {
        portalScope = 'RADIOLOGY';
        route = `/lab/radiology?patientId=${encodeURIComponent(p.id)}`;
      } else {
        route = `/lab/sample-intake?q=${encodeURIComponent(p.mti)}`;
      }
      const pendingSamplesCount = await this.prisma.labSample.count({
        where: {
          patientId: p.id,
          status: {
            in: [
              SampleStatus.AWAITING_COLLECTION,
              SampleStatus.IN_TRANSIT,
              SampleStatus.RECEIVED,
              SampleStatus.PROCESSING,
            ],
          },
        },
      });
      roleSummary = {
        isRadiology,
        pendingSamplesCount,
      };
    } else if (staff.role === Role.RECEPTIONIST) {
      route = `/reception/citizens?q=${encodeURIComponent(p.mti)}`;
      roleSummary = {
        cardId: card.id,
        cardType: card.cardType ?? dto.cardType ?? null,
        keyVersion: card.keyVersion,
        printedAt: card.printedAt,
        hasUidBinding: Boolean(card.uidHash),
      };
    } else {
      roleSummary = {
        verified: true,
        cardStatus: card.status,
      };
    }

    await this.logSecurityEvent(
      'NFC_HARDWARE_SCAN',
      p.id,
      200,
      ip,
      staff.id,
      staff.role,
    );

    const citizenUser = await this.prisma.user.findUnique({
      where: { patientId: p.id },
      select: { id: true },
    });
    if (citizenUser) {
      const recentScanNotif = await this.prisma.pushNotification.findFirst({
        where: {
          userId: citizenUser.id,
          titleEn: 'Smart NFC Card Scanned',
          sentAt: { gte: new Date(Date.now() - 3 * 60_000) },
        },
        select: { id: true },
      });
      if (!recentScanNotif) {
        const facilityAr = staffMeta?.facilityAr || 'منشأة طبية معتمدة';
        const facilityEn = staffMeta?.facilityEn || 'Verified MNIS Facility';
        await this.notifs
          .sendToUser(
            citizenUser.id,
            NotifType.GENERAL,
            'Smart NFC Card Scanned',
            'تم مسح بطاقتك الطبية الذكية (NFC)',
            `Your MNIS smart card was scanned at ${facilityEn} (${staff.role}).`,
            `تم قراءة بطاقتك الطبية الذكية في ${facilityAr} (${staff.role}).`,
            {
              cardId: card.id,
              mti: p.mti,
              portalScope,
            },
          )
          .catch(() => undefined);
      }
    }

    return {
      verified: true,
      uidMatched: Boolean(card.uidHash),
      cardId: card.id,
      cardType: card.cardType ?? dto.cardType ?? null,
      keyVersion: card.keyVersion,
      portalScope,
      route,
      scannedAt: new Date().toISOString(),
      patient: {
        id: p.id,
        mti: p.mti,
        fullNameEn: p.fullNameEn,
        fullNameAr: p.fullNameAr,
        sex: p.sex,
        birthDate: p.birthDate,
        bloodType: p.bloodType,
        governorate: p.governorate,
        insuranceActive: p.insuranceActive,
      },
      roleSummary,
    };
  }

  async revoke(cardId: string, reason: string, userId: string) {
    const card = await this.prisma.nfcCard.findUnique({ where: { id: cardId } });
    if (!card) throw new NotFoundException('CARD_NOT_FOUND');
    if (card.status !== NfcCardStatus.ACTIVE) {
      throw new ConflictException('CARD_NOT_ACTIVE');
    }

    const updated = await this.prisma.nfcCard.update({
      where: { id: cardId },
      data: {
        status: NfcCardStatus.REVOKED,
        revokedById: userId,
        revokedAt: new Date(),
        revokeReason: reason,
      },
    });

    const citizenUser = await this.prisma.user.findUnique({
      where: { patientId: card.patientId },
      select: { id: true },
    });
    if (citizenUser) {
      await this.notifs
        .sendToUser(
          citizenUser.id,
          NotifType.CARD_REVOKED,
          'Emergency NFC Card Revoked',
          'تم إيقاف بطاقة الطوارئ NFC الخاصة بك',
          `Your emergency NFC card was revoked (Reason: ${reason}).`,
          `تم إيقاف بطاقة الطوارئ الذكية الخاصة بك أمنياً (السبب: ${reason}).`,
          { cardId: card.id, reason },
        )
        .catch(() => undefined);
    }

    return updated;
  }

  async requestReplacement(patientId: string, userId: string) {
    const activeCard = await this.prisma.nfcCard.findFirst({
      where: { patientId, status: NfcCardStatus.ACTIVE },
    });

    const created = await this.prisma.$transaction(async (tx) => {
      if (activeCard) {
        await tx.nfcCard.update({
          where: { id: activeCard.id },
          data: {
            status: NfcCardStatus.REPLACED,
            revokedById: userId,
            revokedAt: new Date(),
            revokeReason: 'REPLACED',
          },
        });
      }

      const rawToken = randomBytes(32).toString('hex').toUpperCase();
      const tokenHash = this.crypto.sha256(rawToken);

      const card = await tx.nfcCard.create({
        data: {
          patientId,
          tokenHash,
          status: NfcCardStatus.ACTIVE,
          printedById: userId,
        },
      });

      return { cardId: card.id, token: rawToken };
    });

    if (activeCard) {
      const citizenUser = await this.prisma.user.findUnique({
        where: { patientId },
        select: { id: true },
      });
      if (citizenUser) {
        await this.notifs
          .sendToUser(
            citizenUser.id,
            NotifType.CARD_REVOKED,
            'Emergency NFC Card Replaced',
            'تم استبدال بطاقة الطوارئ NFC الخاصة بك',
            'Your previous emergency NFC card was deactivated and replaced with a new active card.',
            'تم إيقاف بطاقة الطوارئ الذكية السابقة وإصدار بطاقة بديلة مفعّلة لك.',
            { oldCardId: activeCard.id, newCardId: created.cardId },
          )
          .catch(() => undefined);
      }
    }

    return created;
  }

  async verify(token: string, ip?: string, uid?: string) {
    const clean = token.trim().replace(/^MNIS-MTI:/i, '');
    const tokenHash = this.crypto.sha256(clean);
    let card = await this.prisma.nfcCard.findUnique({
      where: { tokenHash },
      include: { patient: true },
    });

    if (!card && clean.toUpperCase().startsWith('MTI-')) {
      const patient = await this.prisma.patient.findUnique({
        where: { mti: clean.toUpperCase() },
      });
      if (patient) {
        card = await this.prisma.nfcCard.findFirst({
          where: { patientId: patient.id, status: NfcCardStatus.ACTIVE },
          include: { patient: true },
        });
      }
    }

    if (!card || card.status !== NfcCardStatus.ACTIVE) {
      throw new NotFoundException('CARD_INVALID_OR_REVOKED');
    }

    if (uid && uid.trim().length > 0 && card.uidHash) {
      const uidHash = this.hashUid(this.normalizeUid(uid));
      if (card.uidHash !== uidHash) {
        await this.logSecurityEvent('NFC_CLONE_ATTEMPT', card.patientId, 403, ip);
        throw new NotFoundException('CARD_UID_MISMATCH_OR_CLONED');
      }
    }

    await this.prisma.auditLog
      .create({
        data: {
          method: 'POST',
          path: '/v1/nfc-cards/verify',
          resourceType: 'BREAK_GLASS_NFC',
          resourceId: card.patientId,
          statusCode: 200,
          ip: ip ?? null,
        },
      })
      .catch(() => undefined);

    const citizenUser = await this.prisma.user.findUnique({
      where: { patientId: card.patientId },
      select: { id: true },
    });
    if (citizenUser) {
      const recentScanNotif = await this.prisma.pushNotification.findFirst({
        where: {
          userId: citizenUser.id,
          titleEn: 'Emergency NFC Card Scanned',
          sentAt: { gte: new Date(Date.now() - 5 * 60_000) },
        },
        select: { id: true },
      });
      if (!recentScanNotif) {
        const cardRef = card.id.slice(0, 8).toUpperCase();
        await this.notifs
          .sendToUser(
            citizenUser.id,
            NotifType.GENERAL,
            'Emergency NFC Card Scanned',
            'تنبيه طوارئ: تم مسح بطاقة الطوارئ NFC الخاصة بك',
            `Your emergency NFC card (#${cardRef}) was scanned via Break-Glass emergency protocol.`,
            `تم مسح بطاقة الطوارئ الذكية الخاصة بك (#${cardRef}) عبر بروتوكول الطوارئ السريع (Break-Glass).`,
            { cardId: card.id, mti: card.patient.mti },
          )
          .catch(() => undefined);
      }
    }

    return {
      cardId: card.id,
      printedAt: card.printedAt,
      verifiedAt: new Date().toISOString(),
      mti: card.patient.mti,
      fullNameEn: card.patient.fullNameEn,
      fullNameAr: card.patient.fullNameAr,
      bloodType: card.patient.bloodType,
      governorate: card.patient.governorate,
      insuranceActive: card.patient.insuranceActive,
      allergies: card.patient.allergies,
      chronicConditions: card.patient.chronicConditions,
      organDonor: card.patient.organDonor,
    };
  }

  async listCards(patientId: string) {
    const rows = await this.prisma.nfcCard.findMany({
      where: { patientId },
      orderBy: { printedAt: 'desc' },
      select: {
        id: true,
        status: true,
        cardType: true,
        keyVersion: true,
        uidHash: true,
        printedAt: true,
        revokedAt: true,
        revokeReason: true,
      },
    });
    return rows.map(({ uidHash, ...rest }) => ({
      ...rest,
      hasUidBinding: Boolean(uidHash),
    }));
  }
}

// --- Controller ---
@ApiTags('nfc-cards')
@ApiBearerAuth()
@Audit('NFC_CARD')
@Controller('nfc-cards')
export class NfcCardsController {
  constructor(private svc: NfcCardsService) {}

  @Post('print')
  @Roles(Role.RECEPTIONIST, Role.DOCTOR)
  printCard(@Body() dto: PrintCardDto, @CurrentUser() user: AuthUser) {
    return this.svc.print(dto.patientId, user.id);
  }

  @Post('hardware/prepare')
  @Roles(Role.RECEPTIONIST, Role.DOCTOR, Role.ADMIN)
  prepareHardwareCard(
    @Body() dto: PrepareHardwareCardDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.svc.prepareHardwareCard(dto, user.id);
  }

  @Post('hardware/confirm')
  @Roles(Role.RECEPTIONIST, Role.DOCTOR, Role.ADMIN)
  confirmHardwareCard(
    @Body() dto: ConfirmHardwareCardDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.svc.confirmHardwareCard(dto, user.id);
  }

  @Post('hardware/read-key')
  @Roles(
    Role.DOCTOR,
    Role.PHARMACIST,
    Role.LAB_TECH,
    Role.HOSPITAL_STAFF,
    Role.RECEPTIONIST,
    Role.ADMIN,
  )
  getReadKey(@Body() dto: CardUidDto) {
    return this.svc.getReadKeyForUid(dto.uid);
  }

  @Public()
  @Throttle({ default: { limit: 15, ttl: 60_000 } })
  @Post('verify-key')
  getEmergencyReadKey(@Body() dto: CardUidDto) {
    return this.svc.getReadKeyForUid(dto.uid);
  }

  @Post('hardware/unlock-key')
  @Roles(Role.RECEPTIONIST, Role.ADMIN)
  getUnlockKey(@Body() dto: CardUidDto) {
    return this.svc.getUnlockKeyForUid(dto.uid);
  }

  @Post('scan')
  @Roles(
    Role.DOCTOR,
    Role.PHARMACIST,
    Role.LAB_TECH,
    Role.HOSPITAL_STAFF,
    Role.RECEPTIONIST,
    Role.ADMIN,
  )
  scanHardwareCard(
    @Body() dto: ScanHardwareCardDto,
    @CurrentUser() user: AuthUser,
    @Req() req: Request,
  ) {
    return this.svc.scanHardwareCard(dto, user, req.ip);
  }

  @Patch(':id/revoke')
  @Roles(Role.RECEPTIONIST, Role.DOCTOR)
  revokeCard(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RevokeCardDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.svc.revoke(id, dto.revokeReason, user.id);
  }

  @Post('replace')
  @Roles(Role.RECEPTIONIST, Role.DOCTOR)
  replaceCard(@Body() dto: PrintCardDto, @CurrentUser() user: AuthUser) {
    return this.svc.requestReplacement(dto.patientId, user.id);
  }

  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('verify')
  verifyCard(@Body() dto: VerifyCardDto, @Req() req: Request) {
    return this.svc.verify(dto.token, req.ip, dto.uid);
  }

  @Get('patient/:patientId')
  @Roles(Role.RECEPTIONIST, Role.DOCTOR)
  listCards(@Param('patientId', ParseUUIDPipe) patientId: string) {
    return this.svc.listCards(patientId);
  }
}

// --- Module ---
@Module({
  imports: [PrismaModule, CryptoModule, NotificationsModule],
  controllers: [NfcCardsController],
  providers: [NfcCardsService],
  exports: [NfcCardsService],
})
export class NfcCardsModule {}
