import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { NfcCardStatus, NotifType, Role } from '@prisma/client';
import * as argon2 from 'argon2';
import { randomBytes } from 'crypto';
import { AuthStateCache } from '../common/auth-state-cache';
import { PrismaService } from '../prisma/prisma.service';
import { CryptoService } from '../common/crypto.service';
import { AuthUser } from '../common/decorators';
import { generateTempPassword } from '../common/password.util';
import {
  assertPhoneAvailable,
  maskPhone,
  normalizePhoneE164,
  rethrowPhoneConflict,
} from '../common/phone.util';
import { PATIENT_PUBLIC_SELECT } from '../patients/patient.select';
import { CreatePatientDto, PatientsService } from '../patients/patients.service';
import { NotificationsService } from '../notifications/notifications.service';
import { UpdateCitizenAddressDto, SendCitizenPushDto } from './dto/reception.dto';

/** Citizens cannot self-register: reception opens the account on the first visit and hands over a one-time temporary password + NFC emergency token. */
@Injectable()
export class ReceptionService {
  constructor(
    private prisma: PrismaService,
    private crypto: CryptoService,
    private patients: PatientsService,
    private notifs: NotificationsService,
    private authCache: AuthStateCache,
  ) {}

  async openAccount(dto: CreatePatientDto, receptionistId?: string) {
    const normalizedPhone = normalizePhoneE164(dto.phone);
    const existing = await this.prisma.patient.findUnique({
      where: { nationalIdIdx: this.crypto.blindIndex(dto.nationalId) },
    });
    let patient = existing ?? (await this.patients.create(dto));
    if (existing) {
      const addressAr = dto.addressAr?.trim() || dto.addressEn?.trim();
      const addressEn = dto.addressEn?.trim() || dto.addressAr?.trim();
      const phoneChanged = Boolean(normalizedPhone && existing.phone !== normalizedPhone);
      if (phoneChanged) {
        await assertPhoneAvailable(this.prisma, normalizedPhone, existing.id);
      }
      const cleanPhotoUrl = dto.photoUrl?.trim() || undefined;
      if (phoneChanged || addressAr || dto.governorate || dto.district || cleanPhotoUrl) {
        try {
          patient = await this.prisma.patient.update({
            where: { id: existing.id },
            data: {
              ...(phoneChanged ? { phone: normalizedPhone, phoneVerifiedAt: null } : {}),
              ...(dto.governorate ? { governorate: dto.governorate } : {}),
              ...(dto.district ? { district: dto.district } : {}),
              ...(addressAr ? { addressAr, addressEn } : {}),
              ...(cleanPhotoUrl ? { photoUrl: cleanPhotoUrl } : {}),
            },
          });
        } catch (err) {
          rethrowPhoneConflict(err);
        }
        if (phoneChanged) this.authCache.clear();
      }
    }
    if (await this.prisma.user.findUnique({ where: { patientId: patient.id } })) {
      throw new ConflictException('ACCOUNT_ALREADY_EXISTS');
    }
    const temp = generateTempPassword();
    await this.prisma.user.create({
      data: {
        role: Role.PATIENT,
        patientId: patient.id,
        fullNameEn: patient.fullNameEn,
        fullNameAr: patient.fullNameAr,
        passwordHash: await argon2.hash(temp),
        mustChangePassword: true,
      },
    });

    // Automatically issue an active NFC card for the citizen on account opening
    const rawNfcToken = randomBytes(32).toString('hex').toUpperCase();
    const tokenHash = this.crypto.sha256(rawNfcToken);
    const activeCard = await this.prisma.nfcCard.findFirst({
      where: { patientId: patient.id, status: NfcCardStatus.ACTIVE },
    });
    if (!activeCard) {
      await this.prisma.nfcCard.create({
        data: {
          patientId: patient.id,
          tokenHash,
          status: NfcCardStatus.ACTIVE,
          printedById: receptionistId ?? null,
        },
      });
    }

    return {
      patientId: patient.id,
      mti: patient.mti,
      loginId: dto.nationalId,
      phone: patient.phone ?? null,
      temporaryPassword: temp,
      nfcToken: activeCard ? undefined : rawNfcToken,
    };
  }

  async resetCitizenPassword(patientId: string) {
    const user = await this.prisma.user.findUnique({ where: { patientId } });
    if (!user) throw new NotFoundException('NO_ACCOUNT_FOR_PATIENT');
    const temp = generateTempPassword();
    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: user.id },
        data: {
          passwordHash: await argon2.hash(temp),
          mustChangePassword: true,
          failedLogins: 0,
          lockedUntil: null,
        },
      }),
      this.prisma.refreshToken.updateMany({
        where: { userId: user.id, revokedAt: null },
        data: { revokedAt: new Date() },
      }),
    ]);
    this.authCache.invalidate(user.id);
    return { temporaryPassword: temp };
  }

  async updateCitizenPhone(patientId: string, rawPhone: string) {
    const normalized = normalizePhoneE164(rawPhone);
    if (!normalized) throw new BadRequestException('INVALID_PHONE_NUMBER');

    const patient = await this.prisma.patient.findUnique({ where: { id: patientId } });
    if (!patient) throw new NotFoundException('PATIENT_NOT_FOUND');

    const changed = patient.phone !== normalized;
    if (changed) await assertPhoneAvailable(this.prisma, normalized, patientId);
    let updated: { id: string; phone: string | null; phoneVerifiedAt: Date | null };
    try {
      updated = await this.prisma.patient.update({
        where: { id: patientId },
        data: {
          phone: normalized,
          ...(changed ? { phoneVerifiedAt: null } : {}),
        },
        select: { id: true, phone: true, phoneVerifiedAt: true },
      });
    } catch (err) {
      rethrowPhoneConflict(err);
    }

    if (changed) {
      const citizenUser = await this.prisma.user.findUnique({
        where: { patientId },
        select: { id: true },
      });
      if (citizenUser) {
        this.authCache.invalidate(citizenUser.id);
        await this.notifs
          .sendToUser(
            citizenUser.id,
            NotifType.GENERAL,
            'Phone Number Updated',
            'تم تسجيل رقم هاتفك في الاستقبال',
            'Reception registered your mobile number. Please confirm it by SMS inside the MNIS app to continue.',
            'قام مكتب الاستقبال بتسجيل رقم هاتفك. يرجى تأكيده بكود SMS داخل تطبيق MNIS للمتابعة.',
            { event: 'PHONE_UPDATED' },
          )
          .catch(() => undefined);
      }
    }

    return {
      patientId: updated.id,
      phone: updated.phone,
      phoneMasked: maskPhone(updated.phone),
      phoneVerifiedAt: updated.phoneVerifiedAt,
    };
  }

  async sendCitizenPush(patientId: string, dto: SendCitizenPushDto) {
    const citizenUser = await this.prisma.user.findUnique({
      where: { patientId },
      select: { id: true },
    });
    if (!citizenUser) throw new NotFoundException('NO_ACCOUNT_FOR_PATIENT');

    const { notification, tokensCount, delivery } = await this.notifs.sendToUserWithDelivery(
      citizenUser.id,
      NotifType.GENERAL,
      dto.titleEn.trim(),
      dto.titleAr.trim(),
      dto.bodyEn.trim(),
      dto.bodyAr.trim(),
      { event: 'RECEPTION_MESSAGE' },
    );
    return {
      ok: true,
      notificationId: notification.id,
      tokensCount,
      sent: delivery.sent,
    };
  }

  async updateCitizenAddress(patientId: string, dto: UpdateCitizenAddressDto) {
    const patient = await this.prisma.patient.findUnique({
      where: { id: patientId },
      select: { id: true },
    });
    if (!patient) throw new NotFoundException('PATIENT_NOT_FOUND');

    const cleanAr = dto.addressAr.trim();
    const cleanEn = dto.addressEn?.trim() || cleanAr;
    return this.prisma.patient.update({
      where: { id: patientId },
      data: {
        ...(dto.governorate !== undefined ? { governorate: dto.governorate.trim() || null } : {}),
        ...(dto.district !== undefined ? { district: dto.district.trim() || null } : {}),
        addressAr: cleanAr,
        addressEn: cleanEn,
      },
      select: PATIENT_PUBLIC_SELECT,
    });
  }

  async updateCitizenPhoto(patientId: string, photoUrl: string) {
    const clean = photoUrl?.trim();
    if (!clean || (!clean.startsWith('data:image/') && !clean.startsWith('http'))) {
      throw new BadRequestException('INVALID_PHOTO_FORMAT');
    }
    const patient = await this.prisma.patient.findUnique({
      where: { id: patientId },
      select: { id: true },
    });
    if (!patient) throw new NotFoundException('PATIENT_NOT_FOUND');

    return this.prisma.patient.update({
      where: { id: patientId },
      data: { photoUrl: clean },
      select: PATIENT_PUBLIC_SELECT,
    });
  }

  listPendingDeletionRequests() {
    return this.prisma.patient.findMany({
      where: { deletionRequestedAt: { not: null } },
      orderBy: { deletionRequestedAt: 'desc' },
      select: PATIENT_PUBLIC_SELECT,
    });
  }

  async requestCitizenDeletion(patientId: string, reason: string, actor?: AuthUser) {
    const patient = await this.prisma.patient.findUnique({
      where: { id: patientId },
      select: { id: true },
    });
    if (!patient) throw new NotFoundException('PATIENT_NOT_FOUND');

    const actorUser = actor?.id
      ? await this.prisma.user.findUnique({
          where: { id: actor.id },
          select: { fullNameAr: true, fullNameEn: true },
        })
      : null;

    const requestedByName = actorUser
      ? `${actorUser.fullNameAr} (${actorUser.fullNameEn})`
      : (actor?.role ?? 'RECEPTIONIST');

    const updated = await this.prisma.patient.update({
      where: { id: patientId },
      data: {
        deletionRequestedAt: new Date(),
        deletionReason: reason.trim(),
        deletionRequestedById: actor?.id ?? null,
        deletionRequestedByName: requestedByName,
      },
      select: PATIENT_PUBLIC_SELECT,
    });

    void this.notifs
      .notifyRoles(
        [Role.EXECUTIVE],
        NotifType.GENERAL,
        `Citizen Account Deletion Approval Needed (${updated.mti})`,
        `طلب حذف مواطن بانتظار اعتماد الوزارة (${updated.mti})`,
        `Reception requested permanent deletion for ${updated.fullNameEn} (${updated.mti}): ${reason.trim()}`,
        `رفع الاستقبال طلب حذف حساب المواطن ${updated.fullNameAr} (${updated.mti}): ${reason.trim()}`,
        {
          category: 'CITIZEN_DELETION',
          patientId,
          href: '/analytics/ministries',
          severity: 'WARNING',
        },
      )
      .catch(() => undefined);

    return updated;
  }

  async rejectCitizenDeletion(patientId: string) {
    const patient = await this.prisma.patient.findUnique({
      where: { id: patientId },
      select: { id: true },
    });
    if (!patient) throw new NotFoundException('PATIENT_NOT_FOUND');

    return this.prisma.patient.update({
      where: { id: patientId },
      data: {
        deletionRequestedAt: null,
        deletionReason: null,
        deletionRequestedById: null,
        deletionRequestedByName: null,
      },
      select: PATIENT_PUBLIC_SELECT,
    });
  }

  async approveCitizenDeletion(patientId: string) {
    const patient = await this.prisma.patient.findUnique({
      where: { id: patientId },
      select: { id: true, mti: true, deletionRequestedAt: true },
    });
    if (!patient) throw new NotFoundException('PATIENT_NOT_FOUND');
    if (!patient.deletionRequestedAt) {
      throw new BadRequestException('NO_DELETION_REQUEST_PENDING');
    }

    await this.prisma.$transaction(
      async (tx) => {
        // Batch 1: independent child records (parallelized for remote DB latency)
        await Promise.all([
          tx.orCase.deleteMany({ where: { patientId } }),
          tx.bed.updateMany({
            where: { patientId },
            data: { patientId: null, status: 'AVAILABLE', acuity: null, admittedAt: null },
          }),
          tx.erCase.deleteMany({ where: { patientId } }),
          tx.conditionFlag.deleteMany({ where: { patientId } }),
          tx.radiologyUpload.deleteMany({ where: { patientId } }),
          tx.renewalRequest.deleteMany({ where: { patientId } }),
          tx.pharmacyClaim.deleteMany({ where: { patientId } }),
          tx.chronicAllowance.deleteMany({ where: { patientId } }),
          tx.medicationReminder.deleteMany({ where: { patientId } }),
          tx.visit.deleteMany({ where: { patientId } }),
          tx.appointment.deleteMany({ where: { patientId } }),
          tx.referral.deleteMany({ where: { patientId } }),
          tx.document.deleteMany({ where: { patientId } }),
          tx.shareToken.deleteMany({ where: { patientId } }),
          tx.nfcCard.deleteMany({ where: { patientId } }),
        ]);

        // Batch 2: parent clinical orders whose child claims/flags/reminders are cleared
        await Promise.all([
          tx.labSample.deleteMany({ where: { patientId } }),
          tx.prescription.deleteMany({ where: { patientId } }),
        ]);

        // Batch 3: user auth & notification tokens
        const citizenUser = await tx.user.findUnique({
          where: { patientId },
          select: { id: true },
        });
        if (citizenUser) {
          await Promise.all([
            tx.pushNotification.deleteMany({ where: { userId: citizenUser.id } }),
            tx.refreshToken.deleteMany({ where: { userId: citizenUser.id } }),
            tx.pushToken.deleteMany({ where: { userId: citizenUser.id } }),
          ]);
          await tx.user.delete({ where: { id: citizenUser.id } });
        }

        // Batch 4: citizen record
        await tx.patient.delete({ where: { id: patientId } });
      },
      { maxWait: 15_000, timeout: 30_000 },
    );

    this.authCache.clear();
    return { deleted: true, patientId, mti: patient.mti };
  }
}
