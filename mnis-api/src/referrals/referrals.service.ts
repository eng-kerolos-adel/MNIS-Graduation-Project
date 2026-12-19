import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  ConsentMethod,
  NotifType,
  Prisma,
  Referral,
  ReferralStatus,
  ReferralTarget,
  ReferralUrgency,
  Role,
} from '@prisma/client';
import { randomBytes } from 'crypto';
import { AuthUser } from '../common/decorators';
import { LIST_LIMIT } from '../common/pagination';
import { CryptoService } from '../common/crypto.service';
import { FACILITY_TYPES_FOR_TARGET, FacilitiesService } from '../facilities/facilities.service';
import { PrismaService } from '../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { PATIENT_PUBLIC_SELECT } from '../patients/patient.select';
import { CreateReferralDto, ActOnReferralDto } from './dto/referrals.dto';
import {
  OPEN_REFERRAL_STATUSES,
  REFERRAL_TRANSITIONS,
  TARGET_ROLE_MAP,
  WITHDRAWABLE_STATUSES,
  patientReferralSelect,
  referralInclude,
} from './referrals.helpers';

const TARGET_LABEL: Record<ReferralTarget, { en: string; ar: string }> = {
  HOSPITAL: { en: 'Hospital', ar: 'المستشفى' },
  LAB: { en: 'Laboratory', ar: 'المعمل' },
  PHARMACY: { en: 'Pharmacy', ar: 'الصيدلية' },
};

const STAFF_HREF: Record<ReferralTarget, string> = {
  HOSPITAL: '/hospital/er-triage',
  LAB: '/lab/sample-intake',
  PHARMACY: '/pharmacy/dispensing-queue',
};

type ReferralRow = Prisma.ReferralGetPayload<{ include: typeof referralInclude }>;

/**
 * Referral lifecycle between a referring doctor and one specific receiving facility:
 *   PENDING → ACCEPTED → IN_PROGRESS → COMPLETED (with a result returned to doctor + patient)
 *   PENDING/ACCEPTED → REJECTED (by the facility) or CANCELLED (by the doctor, or the patient
 *   withdrawing consent). Only staff of the receiving facility can act on it, and they can open
 *   the patient's file only while it is open and the patient's consent stands.
 */
@Injectable()
export class ReferralsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifs: NotificationsService,
    private readonly crypto: CryptoService,
    private readonly facilities: FacilitiesService,
  ) {}

  private mapReferral(r: ReferralRow) {
    return {
      ...r,
      targetType: r.target,
      clinicalNoteEn: r.reasonEn,
      clinicalNoteAr: r.reasonAr,
      consentActive: Boolean(r.consentAt && !r.consentRevokedAt),
    };
  }

  private placeName(r: {
    targetFacility?: { nameEn: string; nameAr: string } | null;
    targetDepartment?: { nameEn: string; nameAr: string } | null;
    target: ReferralTarget;
  }) {
    const f = r.targetFacility;
    const d = r.targetDepartment;
    return {
      en: f ? `${f.nameEn}${d ? ` — ${d.nameEn}` : ''}` : TARGET_LABEL[r.target].en,
      ar: f ? `${f.nameAr}${d ? ` — ${d.nameAr}` : ''}` : TARGET_LABEL[r.target].ar,
    };
  }

  async create(dto: CreateReferralDto, sender: AuthUser) {
    const patient = await this.prisma.patient.findUnique({
      where: { id: dto.patientId },
      select: { id: true, fullNameEn: true, fullNameAr: true },
    });
    if (!patient) throw new NotFoundException('PATIENT_NOT_FOUND');

    const target = dto.target || dto.targetType || ReferralTarget.HOSPITAL;
    const facility = await this.facilities.requireReceiving(
      dto.targetFacilityId,
      FACILITY_TYPES_FOR_TARGET[target],
    );
    const department = dto.targetDepartmentId
      ? await this.prisma.facilityDepartment.findFirst({
          where: { id: dto.targetDepartmentId, facilityId: facility.id, isActive: true },
          select: { id: true, nameEn: true, nameAr: true },
        })
      : null;
    if (dto.targetDepartmentId && !department)
      throw new BadRequestException('DEPARTMENT_NOT_FOUND');

    const reasonEn =
      dto.reasonEn || dto.clinicalNoteEn || 'Referred for specialist evaluation and follow-up.';
    const reasonAr =
      dto.reasonAr || dto.clinicalNoteAr || 'تحويل طبي لتقييم الاستشاري والمتابعة المتخصصة.';
    const testPanel =
      target === ReferralTarget.LAB ? dto.testPanel?.trim() || reasonEn : (dto.testPanel ?? null);
    const medicationEn =
      target === ReferralTarget.PHARMACY
        ? dto.medicationEn?.trim() || reasonEn
        : (dto.medicationEn ?? null);
    const medicationAr =
      target === ReferralTarget.PHARMACY
        ? dto.medicationAr?.trim() || dto.medicationEn?.trim() || reasonAr
        : (dto.medicationAr ?? null);
    // Department text stays filled for older screens: the chosen department, else free text,
    // else the facility itself.
    const departmentEn =
      department?.nameEn ||
      dto.departmentEn?.trim() ||
      (target === ReferralTarget.HOSPITAL ? facility.nameEn : null);
    const departmentAr =
      department?.nameAr ||
      dto.departmentAr?.trim() ||
      (target === ReferralTarget.HOSPITAL ? facility.nameAr : null);

    const isCriticalHospital =
      dto.urgency === ReferralUrgency.CRITICAL && target === ReferralTarget.HOSPITAL;
    const now = new Date();

    const res = await this.prisma.$transaction(async (tx) => {
      const referral = await tx.referral.create({
        data: {
          patientId: dto.patientId,
          senderId: sender.id,
          target,
          urgency: dto.urgency,
          reasonEn,
          reasonAr,
          testPanel,
          medicationEn,
          medicationAr,
          departmentEn,
          departmentAr,
          status: ReferralStatus.PENDING,
          targetFacilityId: facility.id,
          targetDepartmentId: department?.id ?? null,
          consentMethod: ConsentMethod.VERBAL_AT_CLINIC,
          consentAt: now,
          consentRecordedById: sender.id,
        },
        include: referralInclude,
      });

      // A lab referral goes straight into that lab's intake queue.
      if (target === ReferralTarget.LAB) {
        await tx.labSample.create({
          data: {
            barcode: `EG${randomBytes(4).toString('hex').toUpperCase()}`,
            patientId: dto.patientId,
            panelEn: testPanel || 'Comprehensive Panel',
            panelAr: testPanel || 'تحليل شامل',
            sampleTypeEn: `Venous Blood @ ${facility.nameEn}`,
            sampleTypeAr: `دم وريدي @ ${facility.nameAr}`,
            orderedById: sender.id,
            priority: dto.urgency === ReferralUrgency.CRITICAL ? 'STAT' : 'ROUTINE',
            status: 'AWAITING_COLLECTION',
            referralId: referral.id,
            labFacilityId: facility.id,
          },
        });
      }

      if (!isCriticalHospital) return referral;

      // CRITICAL + HOSPITAL → open an immediate ER case.
      const erCase = await tx.erCase.create({
        data: {
          patientId: dto.patientId,
          arrivalEn: `Via critical referral → ${facility.nameEn}`,
          arrivalAr: `عبر إحالة حرجة → ${facility.nameAr}`,
          complaintEn: reasonEn,
          complaintAr: reasonAr,
          acuity: 1,
          status: 'TRIAGE',
          // "<department> — <hospital>" lets each hospital's ER board show only its own cases.
          areaEn: department ? `${department.nameEn} — ${facility.nameEn}` : facility.nameEn,
          areaAr: department ? `${department.nameAr} — ${facility.nameAr}` : facility.nameAr,
          referralId: referral.id,
        },
      });
      return tx.referral.update({
        where: { id: referral.id },
        data: { erCaseId: erCase.id },
        include: referralInclude,
      });
    });

    const place = this.placeName(res);
    const critical = dto.urgency === ReferralUrgency.CRITICAL;
    await Promise.all([
      this.notifs.notifyPatient(
        dto.patientId,
        NotifType.REFERRAL_UPDATED,
        'New Medical Referral Issued',
        'تم إصدار تحويل طبي جديد في ملفك',
        `You have been referred to ${place.en} (${reasonEn}).`,
        `تم تحويلك إلى ${place.ar} (${reasonAr}).`,
        { referralId: res.id, target, urgency: dto.urgency, facilityId: facility.id },
        `منظومة MNIS: تم تحويلك إلى ${place.ar}. تابع التفاصيل في تطبيق MNIS.`,
      ),
      this.notifs.notifyFacilityStaff(
        facility.id,
        [TARGET_ROLE_MAP[target]],
        NotifType.NEW_REFERRAL,
        `Incoming ${dto.urgency} referral — ${patient.fullNameEn}`,
        `إحالة ${critical ? 'حرجة' : 'جديدة'} واردة — ${patient.fullNameAr}`,
        `${patient.fullNameEn}: ${reasonEn}`,
        `المواطن ${patient.fullNameAr}: ${reasonAr}`,
        {
          category: 'NEW_REFERRAL',
          referralId: res.id,
          urgency: dto.urgency,
          href: STAFF_HREF[target],
          severity: critical ? 'CRITICAL' : 'INFO',
        },
      ),
    ]).catch(() => undefined);

    return this.mapReferral(res);
  }

  async list(user: AuthUser) {
    const { role } = user;
    let where: Prisma.ReferralWhereInput;
    if (role === Role.ADMIN || role === Role.EXECUTIVE) {
      where = {};
    } else if (role === Role.DOCTOR) {
      where = { senderId: user.id };
    } else {
      const target = (Object.keys(TARGET_ROLE_MAP) as ReferralTarget[]).find(
        (t) => TARGET_ROLE_MAP[t] === role,
      );
      if (!target) throw new ForbiddenException('Your role cannot list referrals');
      // A facility sees only the referrals addressed to it (plus older referrals that were sent
      // before facilities existed and named no facility).
      where = {
        target,
        OR: [
          ...(user.facilityId ? [{ targetFacilityId: user.facilityId }] : []),
          { targetFacilityId: null },
        ],
      };
    }
    const rows = await this.prisma.referral.findMany({
      where,
      include: referralInclude,
      orderBy: [{ urgency: 'desc' }, { createdAt: 'desc' }],
      take: LIST_LIMIT,
    });
    return rows.map((r) => this.mapReferral(r));
  }

  /** The referral, if this staff member may act on it (receiving facility, right role) — else 403. */
  private async loadForReceiver(id: string, user: AuthUser) {
    const referral = await this.prisma.referral.findUnique({
      where: { id },
      include: referralInclude,
    });
    if (!referral) throw new NotFoundException('REFERRAL_NOT_FOUND');
    if (user.role === Role.ADMIN) return referral;
    if (user.role !== TARGET_ROLE_MAP[referral.target])
      throw new ForbiddenException('REFERRAL_WRONG_ROLE');
    if (referral.targetFacilityId && referral.targetFacilityId !== user.facilityId)
      throw new ForbiddenException('REFERRAL_OTHER_FACILITY');
    return referral;
  }

  async act(id: string, dto: ActOnReferralDto, user: AuthUser) {
    const referral = await this.loadForReceiver(id, user);
    const allowed = REFERRAL_TRANSITIONS[referral.status] ?? [];
    if (!allowed.includes(dto.status)) throw new BadRequestException('REFERRAL_INVALID_TRANSITION');
    if (
      dto.status === ReferralStatus.COMPLETED &&
      !dto.resultSummaryEn?.trim() &&
      !dto.resultSummaryAr?.trim()
    )
      throw new BadRequestException('RESULT_SUMMARY_REQUIRED');

    const now = new Date();
    const updated = await this.prisma.$transaction(async (tx) => {
      let erCaseId: string | undefined;
      if (
        referral.target === ReferralTarget.HOSPITAL &&
        dto.status === ReferralStatus.ACCEPTED &&
        !referral.erCaseId
      ) {
        const erCase = await tx.erCase.create({
          data: {
            patientId: referral.patientId,
            arrivalEn: 'Hospital Referral',
            arrivalAr: 'إحالة طبية للمستشفى',
            complaintEn: referral.reasonEn,
            complaintAr: referral.reasonAr,
            acuity: referral.urgency === ReferralUrgency.CRITICAL ? 1 : 3,
            status: 'TRIAGE',
            areaEn: referral.targetFacility
              ? `${referral.targetDepartment ? `${referral.targetDepartment.nameEn} — ` : ''}${referral.targetFacility.nameEn}`
              : referral.departmentEn,
            areaAr: referral.targetFacility
              ? `${referral.targetDepartment ? `${referral.targetDepartment.nameAr} — ` : ''}${referral.targetFacility.nameAr}`
              : referral.departmentAr,
            referralId: referral.id,
          },
        });
        erCaseId = erCase.id;
      }
      // Optimistic guard: the update only applies if nobody changed the status meanwhile.
      const res = await tx.referral.updateMany({
        where: { id, status: referral.status },
        data: {
          status: dto.status,
          decidedById: user.id,
          decidedAt: now,
          ...(dto.status === ReferralStatus.ACCEPTED ? { acceptedAt: now } : {}),
          ...(dto.status === ReferralStatus.IN_PROGRESS ? { startedAt: now } : {}),
          ...(dto.status === ReferralStatus.COMPLETED
            ? {
                completedAt: now,
                resultSummaryEn: this.crypto.sealField(
                  dto.resultSummaryEn?.trim() || dto.resultSummaryAr?.trim(),
                ),
                resultSummaryAr: this.crypto.sealField(
                  dto.resultSummaryAr?.trim() || dto.resultSummaryEn?.trim(),
                ),
              }
            : {}),
          ...(dto.responseNoteEn !== undefined
            ? { responseNoteEn: this.crypto.sealField(dto.responseNoteEn) }
            : {}),
          ...(dto.responseNoteAr !== undefined
            ? { responseNoteAr: this.crypto.sealField(dto.responseNoteAr) }
            : {}),
          ...(erCaseId ? { erCaseId } : {}),
        },
      });
      if (res.count === 0) throw new BadRequestException('REFERRAL_CHANGED_RETRY');
      return tx.referral.findUniqueOrThrow({ where: { id }, include: referralInclude });
    });

    await this.notifyStatusChange(updated, dto.status);
    return this.mapReferral(updated);
  }

  private async notifyStatusChange(r: ReferralRow, status: ReferralStatus) {
    const place = this.placeName(r);
    const c = this.statusText(status, place);
    const data = {
      referralId: r.id,
      patientId: r.patientId,
      newStatus: status,
      target: r.target,
    };
    // The patient gets an SMS only for decisions that matter to them, not every step.
    const sms =
      status === ReferralStatus.ACCEPTED ||
      status === ReferralStatus.REJECTED ||
      status === ReferralStatus.COMPLETED
        ? `منظومة MNIS: ${c.bodyAr} التفاصيل في تطبيق MNIS.`
        : undefined;
    await Promise.all([
      this.notifs.sendToUser(
        r.senderId,
        NotifType.REFERRAL_UPDATED,
        c.titleEn,
        c.titleAr,
        `${r.patient.fullNameEn}: ${c.bodyEn}`,
        `${r.patient.fullNameAr}: ${c.bodyAr}`,
        { ...data, href: '/doctor/referrals' },
      ),
      this.notifs.notifyPatient(
        r.patientId,
        NotifType.REFERRAL_UPDATED,
        c.titleEn,
        c.titleAr,
        c.bodyEn,
        c.bodyAr,
        data,
        sms,
      ),
    ]).catch(() => undefined);
  }

  private statusText(status: ReferralStatus, place: { en: string; ar: string }) {
    switch (status) {
      case ReferralStatus.ACCEPTED:
        return {
          titleEn: 'Referral Accepted',
          titleAr: 'تم قبول التحويل',
          bodyEn: `Your referral to ${place.en} was accepted.`,
          bodyAr: `تم قبول تحويلك إلى ${place.ar}.`,
        };
      case ReferralStatus.IN_PROGRESS:
        return {
          titleEn: 'Referral In Progress',
          titleAr: 'جاري تنفيذ التحويل',
          bodyEn: `${place.en} started working on your referral.`,
          bodyAr: `بدأ ${place.ar} في تنفيذ تحويلك.`,
        };
      case ReferralStatus.COMPLETED:
        return {
          titleEn: 'Referral Completed',
          titleAr: 'اكتمل التحويل',
          bodyEn: `${place.en} completed your referral; the result is in your file.`,
          bodyAr: `أنهى ${place.ar} تحويلك والنتيجة موجودة في ملفك.`,
        };
      case ReferralStatus.REJECTED:
        return {
          titleEn: 'Referral Declined',
          titleAr: 'تم رفض التحويل',
          bodyEn: `${place.en} could not accept your referral. Your doctor will follow up.`,
          bodyAr: `تعذر على ${place.ar} قبول تحويلك، وسيتابع معك طبيبك.`,
        };
      case ReferralStatus.CANCELLED:
        return {
          titleEn: 'Referral Cancelled',
          titleAr: 'تم إلغاء التحويل',
          bodyEn: `The referral to ${place.en} was cancelled.`,
          bodyAr: `تم إلغاء التحويل إلى ${place.ar}.`,
        };
      default:
        return {
          titleEn: 'Referral Updated',
          titleAr: 'تحديث على التحويل',
          bodyEn: `Your referral to ${place.en} was updated.`,
          bodyAr: `تم تحديث تحويلك إلى ${place.ar}.`,
        };
    }
  }

  async cancel(id: string, user: AuthUser) {
    const referral = await this.prisma.referral.findUnique({ where: { id } });
    if (!referral) throw new NotFoundException('REFERRAL_NOT_FOUND');
    if (referral.senderId !== user.id && user.role !== Role.ADMIN)
      throw new ForbiddenException('You can only cancel your own referrals');
    if (!WITHDRAWABLE_STATUSES.includes(referral.status))
      throw new BadRequestException('REFERRAL_CANNOT_CANCEL');
    const updated = await this.prisma.referral.update({
      where: { id },
      data: { status: ReferralStatus.CANCELLED },
      include: referralInclude,
    });
    await this.notifyCancellation(updated, 'doctor');
    return this.mapReferral(updated);
  }

  private async notifyCancellation(r: ReferralRow, by: 'doctor' | 'patient') {
    if (!r.targetFacilityId) return;
    const byAr = by === 'doctor' ? 'الطبيب المحوِّل' : 'المريض (سحب الموافقة)';
    await this.notifs
      .notifyFacilityStaff(
        r.targetFacilityId,
        [TARGET_ROLE_MAP[r.target]],
        NotifType.REFERRAL_UPDATED,
        `Referral cancelled — ${r.patient.fullNameEn}`,
        `تم إلغاء إحالة — ${r.patient.fullNameAr}`,
        `Cancelled by the ${by === 'doctor' ? 'referring doctor' : 'patient (consent withdrawn)'}.`,
        `ألغاها ${byAr}.`,
        { referralId: r.id, href: STAFF_HREF[r.target] },
      )
      .catch(() => undefined);
  }

  // ── Citizen side ────────────────────────────────────────────────────────

  async listForPatient(user: AuthUser) {
    if (!user.patientId) throw new ForbiddenException();
    const rows = await this.prisma.referral.findMany({
      where: { patientId: user.patientId },
      select: patientReferralSelect,
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    return rows.map((r) => ({
      ...r,
      consentActive: Boolean(r.consentAt && !r.consentRevokedAt),
      canWithdrawConsent:
        Boolean(r.consentAt && !r.consentRevokedAt) && WITHDRAWABLE_STATUSES.includes(r.status),
    }));
  }

  /** The patient withdraws consent before the referral is carried out: it is cancelled. */
  async withdrawConsent(id: string, user: AuthUser) {
    const referral = await this.prisma.referral.findUnique({ where: { id } });
    if (!referral || referral.patientId !== user.patientId)
      throw new NotFoundException('REFERRAL_NOT_FOUND');
    if (referral.consentRevokedAt) throw new BadRequestException('CONSENT_ALREADY_WITHDRAWN');
    if (!WITHDRAWABLE_STATUSES.includes(referral.status))
      throw new BadRequestException('CONSENT_CANNOT_WITHDRAW');
    const now = new Date();
    const res = await this.prisma.referral.updateMany({
      where: { id, status: { in: WITHDRAWABLE_STATUSES } },
      data: { consentRevokedAt: now, status: ReferralStatus.CANCELLED },
    });
    if (res.count === 0) throw new BadRequestException('REFERRAL_CHANGED_RETRY');
    const updated = await this.prisma.referral.findUniqueOrThrow({
      where: { id },
      include: referralInclude,
    });
    const place = this.placeName(updated);
    await Promise.all([
      this.notifyCancellation(updated, 'patient'),
      this.notifs.sendToUser(
        updated.senderId,
        NotifType.REFERRAL_UPDATED,
        'Patient withdrew referral consent',
        'المريض سحب موافقته على التحويل',
        `${updated.patient.fullNameEn} withdrew consent; the referral to ${place.en} was cancelled.`,
        `سحب ${updated.patient.fullNameAr} موافقته، وتم إلغاء التحويل إلى ${place.ar}.`,
        { referralId: id, href: '/doctor/referrals' },
      ),
    ]).catch(() => undefined);
    return { id, status: ReferralStatus.CANCELLED, consentRevokedAt: now };
  }

  // ── Patient file for the receiving facility (consent-gated) ────────────

  async patientFile(id: string, user: AuthUser) {
    const referral =
      user.role === Role.DOCTOR
        ? await this.prisma.referral.findFirst({
            where: { id, senderId: user.id },
            include: referralInclude,
          })
        : await this.loadForReceiver(id, user);
    if (!referral) throw new NotFoundException('REFERRAL_NOT_FOUND');
    if (user.role !== Role.DOCTOR) {
      if (!OPEN_REFERRAL_STATUSES.includes(referral.status))
        throw new ForbiddenException('REFERRAL_CLOSED');
      if (!referral.consentAt || referral.consentRevokedAt)
        throw new ForbiddenException('PATIENT_CONSENT_REQUIRED');
    }
    const pid = referral.patientId;
    const [patient, prescriptions, labs, visits, documents] = await Promise.all([
      this.prisma.patient.findUniqueOrThrow({ where: { id: pid }, select: PATIENT_PUBLIC_SELECT }),
      this.prisma.prescription.findMany({
        where: { patientId: pid, status: { not: 'DRAFT' } },
        include: { items: true },
        orderBy: { createdAt: 'desc' },
        take: 20,
      }),
      this.prisma.labSample.findMany({
        where: { patientId: pid, status: 'VERIFIED' },
        include: { results: true },
        orderBy: { verifiedAt: 'desc' },
        take: 20,
      }),
      this.prisma.visit.findMany({
        where: { patientId: pid },
        orderBy: { arrivedAt: 'desc' },
        take: 20,
      }),
      this.prisma.document.findMany({
        where: { patientId: pid },
        select: { id: true, label: true, mimeType: true, status: true, createdAt: true },
        orderBy: { createdAt: 'desc' },
        take: 50,
      }),
    ]);
    return {
      referral: this.mapReferral(referral),
      patient,
      prescriptions,
      labs,
      visits,
      documents,
    };
  }
}

/**
 * True when the patient has an open referral to this facility and their consent stands —
 * used to let lab and hospital staff open the patient's uploaded documents.
 */
export async function hasConsentedOpenReferral(
  prisma: PrismaService,
  patientId: string,
  facilityId: string | null | undefined,
): Promise<boolean> {
  if (!facilityId) return false;
  const hit = await prisma.referral.findFirst({
    where: {
      patientId,
      targetFacilityId: facilityId,
      status: { in: OPEN_REFERRAL_STATUSES },
      consentAt: { not: null },
      consentRevokedAt: null,
    },
    select: { id: true },
  });
  return Boolean(hit);
}

export type { Referral };
