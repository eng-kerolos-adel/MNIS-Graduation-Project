import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ClaimStatus, FacilityType, NotifType, Prisma, Role, RxStatus } from '@prisma/client';
import { randomBytes, timingSafeEqual } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { CryptoService } from '../common/crypto.service';
import { AuthUser } from '../common/decorators';
import { parseMedicationSchedule } from '../common/medication-schedule.util';
import { NotificationsService } from '../notifications/notifications.service';
import { FacilitiesService } from '../facilities/facilities.service';
import { CreateRxDto } from './dto/prescriptions.dto';
import { DispenseDto } from '../pharmacy/dto/pharmacy.dto';
import { StockService } from '../pharmacy/stock.service';
import { buildClaim } from '../pharmacy/claims.service';
import { env } from '../config/env';
import { include } from './prescriptions.helpers';

@Injectable()
export class PrescriptionsService {
  constructor(
    private prisma: PrismaService,
    private crypto: CryptoService,
    private notifs: NotificationsService,
    private facilities: FacilitiesService,
    private stock: StockService,
  ) {}

  /** Only the pharmacy the prescription is assigned to may verify, reject or dispense it. */
  private async assertMyPharmacy(rxId: string, u: AuthUser) {
    const rx = await this.prisma.prescription.findUnique({
      where: { id: rxId },
      select: { pharmacyId: true },
    });
    if (!rx) throw new NotFoundException('RX_NOT_FOUND');
    if (rx.pharmacyId && rx.pharmacyId !== u.facilityId)
      throw new ForbiddenException('RX_ASSIGNED_TO_OTHER_PHARMACY');
  }

  /** Real-time + push to the assigned pharmacy's staff, or to all pharmacists for unassigned ones. */
  private notifyPharmacy(
    pharmacyId: string | null,
    type: NotifType,
    titleEn: string,
    titleAr: string,
    bodyEn: string,
    bodyAr: string,
    data: Record<string, unknown>,
  ) {
    return pharmacyId
      ? this.notifs.notifyFacilityStaff(
          pharmacyId,
          [Role.PHARMACIST],
          type,
          titleEn,
          titleAr,
          bodyEn,
          bodyAr,
          data,
        )
      : this.notifs.notifyRoles([Role.PHARMACIST], type, titleEn, titleAr, bodyEn, bodyAr, data);
  }

  private async hydrateStaff<
    T extends { physicianId: string; verifiedById?: string | null; dispensedById?: string | null },
  >(rows: T[]) {
    const ids = Array.from(
      new Set(
        rows
          .flatMap((r) => [r.physicianId, r.verifiedById, r.dispensedById])
          .filter((x): x is string => !!x),
      ),
    );
    const users = ids.length
      ? await this.prisma.user.findMany({
          where: { id: { in: ids } },
          select: {
            id: true,
            fullNameEn: true,
            fullNameAr: true,
            licenseNo: true,
            specialityEn: true,
            specialityAr: true,
            facilityEn: true,
            facilityAr: true,
          },
        })
      : [];
    const map = new Map(users.map((u) => [u.id, u]));
    return rows.map((r) => ({
      ...r,
      physician: map.get(r.physicianId) ?? null,
      verifiedBy: r.verifiedById ? (map.get(r.verifiedById) ?? null) : null,
      dispensedBy: r.dispensedById ? (map.get(r.dispensedById) ?? null) : null,
    }));
  }

  private assertValidSignature(rx: {
    id: string;
    code: string;
    patientId: string;
    physicianId: string;
    diagnosisEn: string;
    signatureHash: string | null;
    items: Array<{ nameEn: string; dose: string; quantity: number; durationDays: number }>;
  }) {
    const canonical = JSON.stringify({
      id: rx.id,
      patientId: rx.patientId,
      physicianId: rx.physicianId,
      dx: rx.diagnosisEn,
      items: rx.items.map((i) => [i.nameEn, i.dose, i.quantity, i.durationDays]),
    });
    const expected = this.crypto.hmacSign(canonical);
    const matchesHmac =
      !!rx.signatureHash &&
      rx.signatureHash.length === expected.length &&
      timingSafeEqual(Buffer.from(rx.signatureHash, 'utf8'), Buffer.from(expected, 'utf8'));
    if (!matchesHmac) {
      throw new BadRequestException('RX_SIGNATURE_TAMPERED');
    }
  }

  async create(physicianId: string, dto: CreateRxDto) {
    const { items, ...head } = dto;
    if (head.pharmacyId)
      await this.facilities.requireReceiving(head.pharmacyId, [FacilityType.PHARMACY]);
    const anyItemChronic = items.some((i) => i.isChronic);
    const created = await this.prisma.prescription.create({
      data: {
        ...head,
        isChronic: head.isChronic ?? anyItemChronic,
        physicianId,
        code: `RX-${randomBytes(5).toString('hex').toUpperCase()}`,
        items: {
          create: items.map(({ isChronic: itemChronic, ...item }) => ({
            ...item,
            monthlyAllowance:
              head.isChronic || itemChronic
                ? (item.monthlyAllowance ?? item.quantity)
                : item.monthlyAllowance,
          })),
        },
      },
      include,
    });
    const [hydrated] = await this.hydrateStaff([created]);
    return hydrated;
  }

  async list(user: AuthUser, status?: RxStatus, patientId?: string) {
    const where: Prisma.PrescriptionWhereInput = {
      ...(patientId ? { patientId } : {}),
      ...(!patientId && user.role === Role.DOCTOR ? { physicianId: user.id } : {}),
      ...(status
        ? { status }
        : user.role === Role.PHARMACIST
          ? { status: { not: RxStatus.DRAFT } }
          : {}),
      // A pharmacy sees the prescriptions assigned to it, plus unassigned (older) ones.
      ...(user.role === Role.PHARMACIST
        ? {
            OR: [
              ...(user.facilityId ? [{ pharmacyId: user.facilityId }] : []),
              { pharmacyId: null },
            ],
          }
        : {}),
    };
    const rows = await this.prisma.prescription.findMany({
      where,
      include,
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    return this.hydrateStaff(rows);
  }

  private async load(id: string) {
    const rx = await this.prisma.prescription.findUnique({ where: { id }, include });
    if (!rx) throw new NotFoundException('RX_NOT_FOUND');
    const [hydrated] = await this.hydrateStaff([rx]);
    return hydrated;
  }

  async sign(id: string, user: AuthUser) {
    const rx = await this.load(id);
    if (rx.physicianId !== user.id && user.role !== Role.ADMIN)
      throw new ForbiddenException('NOT_YOUR_PRESCRIPTION');
    if (rx.status !== 'DRAFT') throw new BadRequestException('ALREADY_SIGNED');
    if (rx.items.length === 0) throw new BadRequestException('EMPTY_PRESCRIPTION');

    const canonical = JSON.stringify({
      id: rx.id,
      patientId: rx.patientId,
      physicianId: rx.physicianId,
      dx: rx.diagnosisEn,
      items: rx.items.map((i) => [i.nameEn, i.dose, i.quantity, i.durationDays]),
    });
    const signed = await this.prisma.prescription.update({
      where: { id },
      data: {
        status: 'SIGNED',
        signedAt: new Date(),
        signatureHash: this.crypto.hmacSign(canonical),
      },
      include,
    });

    // If chronic prescription (or duration >= 30 days), auto-register ChronicAllowance rows for the patient
    const now = new Date();
    const year = now.getFullYear();
    const month = now.getMonth() + 1;
    const resetAt = new Date(year, month, 1);

    for (const item of signed.items) {
      if (signed.isChronic || item.durationDays >= 30 || item.monthlyAllowance) {
        const limit = item.monthlyAllowance ?? item.quantity;
        await this.prisma.chronicAllowance.upsert({
          where: {
            patientId_itemId_periodYear_periodMonth: {
              patientId: signed.patientId,
              itemId: item.id,
              periodYear: year,
              periodMonth: month,
            },
          },
          create: {
            patientId: signed.patientId,
            prescriptionId: signed.id,
            itemId: item.id,
            nameEn: item.nameEn,
            nameAr: item.nameAr,
            monthlyLimit: limit,
            consumed: 0,
            periodYear: year,
            periodMonth: month,
            resetAt,
          },
          update: {
            monthlyLimit: limit,
          },
        });
      }
    }

    const [hydrated] = await this.hydrateStaff([signed]);

    const [citizenUser, patientRow] = await Promise.all([
      this.prisma.user.findUnique({ where: { patientId: signed.patientId }, select: { id: true } }),
      this.prisma.patient.findUnique({
        where: { id: signed.patientId },
        select: { fullNameAr: true, fullNameEn: true, mti: true },
      }),
    ]);
    await Promise.all([
      this.notifyPharmacy(
        signed.pharmacyId,
        NotifType.NEW_PRESCRIPTION_SIGNED,
        `New Signed Prescription #${signed.code}`,
        `روشتة إلكترونية موقعة جديدة #${signed.code}`,
        `Dr. ${hydrated.physician?.fullNameEn ?? 'Physician'} signed Rx #${signed.code} for ${patientRow?.fullNameEn ?? 'Citizen'} (${signed.items.length} item(s)).`,
        `وقع د. ${hydrated.physician?.fullNameAr ?? 'الطبيب'} روشتة جديدة للمواطن ${patientRow?.fullNameAr ?? ''} (${signed.items.length} صنف دوائي).`,
        {
          category: 'RX_SIGNED',
          prescriptionId: signed.id,
          code: signed.code,
          href: '/pharmacy/rx-verification',
        },
      ),
      citizenUser
        ? this.notifs.sendToUser(
            citizenUser.id,
            NotifType.GENERAL,
            `New E-Prescription #${signed.code}`,
            `تم إصدار روشتة جديدة #${signed.code}`,
            `Your physician signed e-prescription #${signed.code} (${signed.diagnosisEn}). It is ready for pharmacy verification.`,
            `أصدر طبيبك الروشتة الإلكترونية رقم #${signed.code} (${signed.diagnosisAr}) وأُرسلت للصيدلية للصرف.`,
            { category: 'RX_SIGNED', prescriptionId: signed.id, code: signed.code },
          )
        : Promise.resolve(),
    ]).catch(() => undefined);

    return hydrated;
  }

  private async transition(id: string, from: RxStatus, data: Record<string, unknown>) {
    // Conditional update: two pharmacists cannot both win the same transition.
    const r = await this.prisma.prescription.updateMany({
      where: { id, status: from },
      data: data as never,
    });
    if (r.count === 0) {
      await this.load(id);
      throw new BadRequestException('INVALID_STATE_TRANSITION');
    }
    return this.load(id);
  }

  async verify(id: string, u: AuthUser) {
    const existing = await this.prisma.prescription.findUnique({
      where: { id },
      include: { items: true },
    });
    if (!existing) throw new NotFoundException('RX_NOT_FOUND');
    await this.assertMyPharmacy(id, u);
    this.assertValidSignature(existing);
    const verified = await this.transition(id, 'SIGNED', {
      status: 'VERIFIED',
      verifiedById: u.id,
      verifiedAt: new Date(),
    });

    const citizenUser = await this.prisma.user.findUnique({
      where: { patientId: verified.patientId },
      select: { id: true },
    });
    await Promise.all([
      this.notifyPharmacy(
        verified.pharmacyId,
        NotifType.GENERAL,
        `Verified Rx Ready to Dispense #${verified.code}`,
        `روشتة معتمدة جاهزة للصرف #${verified.code}`,
        `Prescription #${verified.code} for ${verified.patient?.fullNameEn ?? 'Citizen'} is verified and queued for dispensing.`,
        `تم التحقق الصيدلي من الروشتة #${verified.code} (${verified.patient?.fullNameAr ?? ''}) وهي جاهزة للصرف الفوري.`,
        {
          category: 'RX_VERIFIED',
          prescriptionId: verified.id,
          code: verified.code,
          href: '/pharmacy/dispensing-queue',
        },
      ),
      citizenUser
        ? this.notifs.sendToUser(
            citizenUser.id,
            NotifType.GENERAL,
            'Prescription Verified by Pharmacist',
            'تمت مراجعة روشتتك واعتمادها بالصيدلية',
            `Prescription #${verified.code} has been clinically verified and is ready for dispensing.`,
            `تم التحقق من سلامة الروشتة #${verified.code} وتجهيزها للصرف من الصيدلية.`,
            { category: 'RX_VERIFIED', prescriptionId: verified.id, code: verified.code },
          )
        : Promise.resolve(),
    ]).catch(() => undefined);

    return verified;
  }

  /** For each item of a prescription, the caller's pharmacy stock lines that match it (best first). */
  async stockOptions(id: string, u: AuthUser) {
    const pharmacy = await this.facilities.requireOwn(u, ['PHARMACY']);
    await this.assertMyPharmacy(id, u);
    const rx = await this.prisma.prescription.findUnique({
      where: { id },
      include: { items: true },
    });
    if (!rx) throw new NotFoundException('RX_NOT_FOUND');
    return Promise.all(
      rx.items.map(async (item) => ({
        itemId: item.id,
        nameEn: item.nameEn,
        nameAr: item.nameAr,
        quantity: item.quantity,
        options: await this.stock.suggest(pharmacy.id, item.nameEn, item.nameAr, item.quantity),
      })),
    );
  }

  /**
   * Dispenses a verified prescription from the pharmacist's own stock. In one transaction: the
   * status moves VERIFIED → DISPENSED, every item's units leave the chosen stock line (which must
   * belong to this pharmacy, be unexpired and have enough units), the unit prices are recorded on
   * the items, and the insurance claim is filed from those prices.
   */
  async dispense(id: string, dto: DispenseDto, u: AuthUser) {
    const pharmacy = await this.facilities.requireOwn(u, ['PHARMACY']);
    const existing = await this.prisma.prescription.findUnique({
      where: { id },
      include: { items: true, patient: { select: { insuranceActive: true } } },
    });
    if (!existing) throw new NotFoundException('RX_NOT_FOUND');
    await this.assertMyPharmacy(id, u);
    this.assertValidSignature(existing);

    const byItem = new Map(dto.allocations.map((a) => [a.itemId, a.inventoryId]));
    if (byItem.size !== dto.allocations.length)
      throw new BadRequestException('DUPLICATE_ITEM_ALLOCATION');
    for (const item of existing.items) {
      if (!byItem.has(item.id)) throw new BadRequestException('STOCK_LINE_REQUIRED_FOR_EVERY_ITEM');
    }
    if (byItem.size !== existing.items.length)
      throw new BadRequestException('UNKNOWN_PRESCRIPTION_ITEM');

    const coveragePct = existing.patient.insuranceActive ? env.INSURANCE_COVERAGE_PCT : 0;
    await this.prisma.$transaction(async (tx) => {
      const flipped = await tx.prescription.updateMany({
        where: { id, status: 'VERIFIED' },
        data: {
          status: 'DISPENSED',
          dispensedById: u.id,
          dispensedAt: new Date(),
          pharmacyId: pharmacy.id,
        },
      });
      if (flipped.count === 0) throw new BadRequestException('INVALID_STATE_TRANSITION');
      const priced: { quantity: number; unitPrice: number }[] = [];
      for (const item of existing.items) {
        const inventoryId = byItem.get(item.id)!;
        const { unitPrice } = await this.stock.take(tx, pharmacy.id, inventoryId, item.quantity);
        await tx.prescriptionItem.update({
          where: { id: item.id },
          data: { dispensedInventoryId: inventoryId, unitPrice },
        });
        priced.push({ quantity: item.quantity, unitPrice });
      }
      await tx.pharmacyClaim.upsert({
        where: { prescriptionId: id },
        create: {
          prescriptionId: id,
          patientId: existing.patientId,
          dispensedById: u.id,
          facilityId: pharmacy.id,
          status: ClaimStatus.PENDING,
          ...buildClaim(priced, coveragePct),
        },
        update: {},
      });
    });
    const dispensed = await this.load(id);

    // Auto-create periodic MedicationReminder schedules for every dispensed medication item
    const dispensedAt = dispensed.dispensedAt ?? new Date();
    const reminderSummaries: Array<{
      id: string;
      drugNameAr: string;
      drugNameEn: string;
      dose: string;
      scheduleTimes: string[];
      durationDays: number;
    }> = [];
    for (const item of dispensed.items) {
      const parsed = parseMedicationSchedule(
        item.frequencyEn,
        item.frequencyAr,
        item.durationDays,
        dispensedAt,
      );
      const reminder = await this.prisma.medicationReminder.upsert({
        where: { prescriptionItemId: item.id },
        create: {
          patientId: dispensed.patientId,
          prescriptionId: dispensed.id,
          prescriptionItemId: item.id,
          drugNameEn: item.nameEn,
          drugNameAr: item.nameAr,
          dose: item.dose,
          frequencyEn: item.frequencyEn,
          frequencyAr: item.frequencyAr,
          timesPerDay: parsed.timesPerDay,
          intervalHours: parsed.intervalHours,
          scheduleTimes: parsed.scheduleTimes,
          durationDays: item.durationDays,
          startsAt: parsed.startsAt,
          endsAt: parsed.endsAt,
          isActive: true,
        },
        update: {
          timesPerDay: parsed.timesPerDay,
          intervalHours: parsed.intervalHours,
          scheduleTimes: parsed.scheduleTimes,
          startsAt: parsed.startsAt,
          endsAt: parsed.endsAt,
          isActive: true,
        },
      });
      reminderSummaries.push({
        id: reminder.id,
        drugNameAr: item.nameAr,
        drugNameEn: item.nameEn,
        dose: item.dose,
        scheduleTimes: parsed.scheduleTimes,
        durationDays: item.durationDays,
      });
    }

    // Notify Citizen on Mobile App & trigger local periodic medication reminders
    const citizenUser = await this.prisma.user.findUnique({
      where: { patientId: dispensed.patientId },
    });
    if (citizenUser) {
      await this.notifs.sendToUser(
        citizenUser.id,
        NotifType.PRESCRIPTION_DISPENSED,
        'Prescription Dispensed — Dose Reminders Active',
        'تم صرف الروشتة وتفعيل منبّه مواعيد الأدوية',
        `Your prescription #${dispensed.code} has been dispensed. ${reminderSummaries.length} periodic medication reminder(s) are now active in your app.`,
        `تم صرف الروشتة رقم #${dispensed.code} (${dispensed.diagnosisAr}) بنجاح وتفعيل تنبيهات دورية لمواعيد (${reminderSummaries.length}) دواء في تطبيقك.`,
        {
          prescriptionId: dispensed.id,
          code: dispensed.code,
          remindersCount: reminderSummaries.length,
          reminders: reminderSummaries,
        },
      );
    }

    return dispensed;
  }

  /**
   * The citizen moves their prescription to another pharmacy before it is dispensed. If the old
   * pharmacy had already verified it, it goes back to "signed" so the new pharmacy checks it again.
   */
  async changePharmacy(id: string, pharmacyId: string, u: AuthUser) {
    const rx = await this.prisma.prescription.findUnique({
      where: { id },
      select: { id: true, code: true, patientId: true, status: true, pharmacyId: true },
    });
    if (!rx || rx.patientId !== u.patientId) throw new NotFoundException('RX_NOT_FOUND');
    if (rx.status !== RxStatus.SIGNED && rx.status !== RxStatus.VERIFIED)
      throw new BadRequestException('RX_PHARMACY_LOCKED');
    if (rx.pharmacyId === pharmacyId) return this.load(id);
    const previousPharmacyId = rx.pharmacyId;
    const pharmacy = await this.facilities.requireReceiving(pharmacyId, [FacilityType.PHARMACY]);
    const res = await this.prisma.prescription.updateMany({
      where: { id, status: rx.status, pharmacyId: previousPharmacyId },
      data: {
        pharmacyId,
        pharmacyChangedAt: new Date(),
        ...(rx.status === RxStatus.VERIFIED
          ? { status: RxStatus.SIGNED, verifiedById: null, verifiedAt: null }
          : {}),
      },
    });
    if (res.count === 0) throw new BadRequestException('INVALID_STATE_TRANSITION');
    const data = { category: 'RX_PHARMACY_CHANGED', prescriptionId: id, code: rx.code };
    await Promise.all([
      this.notifyPharmacy(
        pharmacyId,
        NotifType.NEW_PRESCRIPTION_SIGNED,
        `Prescription moved to your pharmacy #${rx.code}`,
        `روشتة تم تحويلها لصيدليتك #${rx.code}`,
        `The patient chose ${pharmacy.nameEn} to dispense prescription #${rx.code}.`,
        `اختار المريض صيدليتكم لصرف الروشتة #${rx.code}.`,
        { ...data, href: '/pharmacy/rx-verification' },
      ),
      previousPharmacyId
        ? this.notifs.notifyFacilityStaff(
            previousPharmacyId,
            [Role.PHARMACIST],
            NotifType.GENERAL,
            `Prescription #${rx.code} moved to another pharmacy`,
            `الروشتة #${rx.code} انتقلت لصيدلية أخرى`,
            'The patient chose another pharmacy; it was removed from your queue.',
            'اختار المريض صيدلية أخرى وتم رفعها من قائمتكم.',
            data,
          )
        : undefined,
    ]).catch(() => undefined);
    return this.load(id);
  }

  async reject(id: string, reason: string, u: AuthUser) {
    await this.assertMyPharmacy(id, u);
    const rejected = await this.transition(id, 'SIGNED', {
      status: 'REJECTED',
      rejectReason: reason,
      verifiedById: u.id,
      verifiedAt: new Date(),
    });
    const citizenUser = await this.prisma.user.findUnique({
      where: { patientId: rejected.patientId },
      select: { id: true },
    });
    const notifyTargets: Promise<unknown>[] = [
      this.notifs.sendToUser(
        rejected.physicianId,
        NotifType.GENERAL,
        'Prescription Rejected by Pharmacy',
        'رفضت الصيدلية صرف روشتة صادرة منك',
        `Prescription #${rejected.code} was rejected by the pharmacy: ${reason}.`,
        `تم رفض صرف الروشتة رقم #${rejected.code} بواسطة الصيدلية: ${reason}.`,
        { prescriptionId: rejected.id, code: rejected.code, reason },
      ),
    ];
    if (citizenUser) {
      notifyTargets.push(
        this.notifs.sendToUser(
          citizenUser.id,
          NotifType.GENERAL,
          'Prescription Rejected by Pharmacy',
          'تم رفض صرف الروشتة بالصيدلية',
          `Your prescription #${rejected.code} was rejected by the pharmacy (${reason}). Please contact your physician.`,
          `تم رفض صرف الروشتة رقم #${rejected.code} من الصيدلية (${reason}). يرجى مراجعة الطبيب المعالج.`,
          { prescriptionId: rejected.id, code: rejected.code, reason },
        ),
      );
    }
    await Promise.all(notifyTargets).catch(() => undefined);
    return rejected;
  }
}
