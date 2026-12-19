import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  NotifType,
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
import { PrismaService } from '../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { CreateReferralDto, ActOnReferralDto } from './dto/referrals.dto';
import { TARGET_ROLE_MAP, referralInclude } from './referrals.helpers';

@Injectable()
export class ReferralsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifs: NotificationsService,
    private readonly crypto: CryptoService,
  ) {}

  private mapReferral(r: any) {
    return {
      ...r,
      targetType: r.target,
      clinicalNoteEn: r.reasonEn,
      clinicalNoteAr: r.reasonAr,
    };
  }

  async create(dto: CreateReferralDto, senderId: string) {
    const patient = await this.prisma.patient.findUnique({
      where: { id: dto.patientId },
      select: { id: true, fullNameEn: true, fullNameAr: true },
    });
    if (!patient) {
      throw new NotFoundException(`Patient ${dto.patientId} not found`);
    }

    const target = dto.target || dto.targetType || ReferralTarget.HOSPITAL;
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
    const departmentEn =
      target === ReferralTarget.HOSPITAL
        ? dto.departmentEn?.trim() || 'Emergency & Specialty Care'
        : (dto.departmentEn ?? null);
    const departmentAr =
      target === ReferralTarget.HOSPITAL
        ? dto.departmentAr?.trim() || 'الطوارئ والرعاية التخصصية'
        : (dto.departmentAr ?? null);

    const isCriticalHospital =
      dto.urgency === ReferralUrgency.CRITICAL && target === ReferralTarget.HOSPITAL;

    const res = await this.prisma.$transaction(async (tx) => {
      const referral = await tx.referral.create({
        data: {
          patientId: dto.patientId,
          senderId,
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
        },
        include: referralInclude,
      });

      // If LAB referral, also create a LabSample linked to this referral so the target lab intake queue receives it immediately
      if (target === ReferralTarget.LAB) {
        const sampleTypeEn = departmentEn ? `Venous Blood @ ${departmentEn}` : 'Venous Blood';
        const sampleTypeAr =
          departmentAr || departmentEn ? `دم وريدي @ ${departmentAr || departmentEn}` : 'دم وريدي';
        await tx.labSample.create({
          data: {
            barcode: `EG${randomBytes(4).toString('hex').toUpperCase()}`,
            patientId: dto.patientId,
            panelEn: testPanel || 'Comprehensive Panel',
            panelAr: testPanel || 'تحليل شامل',
            sampleTypeEn,
            sampleTypeAr,
            orderedById: senderId,
            priority: dto.urgency === ReferralUrgency.CRITICAL ? 'STAT' : 'ROUTINE',
            status: 'AWAITING_COLLECTION',
            referralId: referral.id,
          },
        });
      }

      if (!isCriticalHospital) {
        return referral;
      }

      // CRITICAL + HOSPITAL → open an immediate ErCase
      const erCase = await tx.erCase.create({
        data: {
          patientId: dto.patientId,
          arrivalEn: 'Via critical referral',
          arrivalAr: 'عبر إحالة حرجة',
          complaintEn: reasonEn,
          complaintAr: reasonAr,
          acuity: 1,
          status: 'TRIAGE',
          areaEn: departmentEn,
          areaAr: departmentAr,
          referralId: referral.id,
        },
      });

      return tx.referral.update({
        where: { id: referral.id },
        data: { erCaseId: erCase.id },
        include: referralInclude,
      });
    });

    const citizenUser = await this.prisma.user.findUnique({
      where: { patientId: dto.patientId },
      select: { id: true },
    });
    const tAr =
      target === ReferralTarget.HOSPITAL
        ? 'المستشفى'
        : target === ReferralTarget.LAB
          ? 'المعمل المركزي'
          : 'الصيدلية';
    const targetRole = TARGET_ROLE_MAP[target];
    const targetHref =
      target === ReferralTarget.HOSPITAL
        ? '/hospital/er-triage'
        : target === ReferralTarget.LAB
          ? '/lab/sample-intake'
          : '/pharmacy/dispensing-queue';
    await Promise.all([
      citizenUser
        ? this.notifs.sendToUser(
            citizenUser.id,
            NotifType.REFERRAL_UPDATED,
            'New Medical Referral Issued',
            'تم إصدار تحويل طبي جديد في ملفك',
            `You have been referred to ${target} (${reasonEn}).`,
            `تم إصدار تحويل طبي لك إلى ${tAr} (${reasonAr}).`,
            { referralId: res.id, target, urgency: dto.urgency },
          )
        : Promise.resolve(),
      this.notifs.notifyRoles(
        [targetRole],
        NotifType.NEW_REFERRAL,
        `Incoming ${dto.urgency} Referral — ${patient.fullNameEn}`,
        `إحالة طبية ${dto.urgency === ReferralUrgency.CRITICAL ? 'حرجة' : 'جديدة'} إلى ${tAr}`,
        `${patient.fullNameEn}: ${reasonEn}`,
        `المواطن ${patient.fullNameAr}: ${reasonAr}`,
        {
          category: 'NEW_REFERRAL',
          referralId: res.id,
          urgency: dto.urgency,
          href: targetHref,
          severity: dto.urgency === ReferralUrgency.CRITICAL ? 'CRITICAL' : 'INFO',
        },
      ),
    ]).catch(() => undefined);

    return this.mapReferral(res);
  }

  async list(role: Role, userId: string) {
    if (role === Role.ADMIN || role === Role.EXECUTIVE) {
      const rows = await this.prisma.referral.findMany({
        include: referralInclude,
        orderBy: { createdAt: 'desc' },
        take: LIST_LIMIT,
      });
      return rows.map((r) => this.mapReferral(r));
    }

    if (role === Role.DOCTOR) {
      const rows = await this.prisma.referral.findMany({
        where: { senderId: userId },
        include: referralInclude,
        orderBy: { createdAt: 'desc' },
        take: LIST_LIMIT,
      });
      return rows.map((r) => this.mapReferral(r));
    }

    const targetMap: Partial<Record<Role, ReferralTarget>> = {
      [Role.HOSPITAL_STAFF]: ReferralTarget.HOSPITAL,
      [Role.LAB_TECH]: ReferralTarget.LAB,
      [Role.PHARMACIST]: ReferralTarget.PHARMACY,
    };

    const target = targetMap[role];
    if (!target) {
      throw new ForbiddenException('Your role cannot list referrals');
    }

    const rows = await this.prisma.referral.findMany({
      where: { target },
      include: referralInclude,
      orderBy: [{ urgency: 'desc' }, { createdAt: 'desc' }],
      take: LIST_LIMIT,
    });

    if (role === Role.HOSPITAL_STAFF || role === Role.LAB_TECH) {
      const actor = await this.prisma.user.findUnique({
        where: { id: userId },
        select: { facilityEn: true, facilityAr: true },
      });
      if (actor?.facilityEn) {
        const myFac = actor.facilityEn.trim().toLowerCase();
        const myFacAr = (actor.facilityAr ?? '').trim();
        return rows
          .filter((r) => {
            const deptEn = (r.departmentEn ?? '').trim().toLowerCase();
            const deptAr = (r.departmentAr ?? '').trim();
            if (!deptEn) return true;
            const targetsSpecificFacility =
              deptEn.includes('hospital') ||
              deptEn.includes('lab') ||
              deptEn.includes('center') ||
              deptEn.includes(' — ');
            if (!targetsSpecificFacility) return true;
            return (
              deptEn === myFac || deptEn.includes(myFac) || (!!myFacAr && deptAr.includes(myFacAr))
            );
          })
          .map((r) => this.mapReferral(r));
      }
    }

    return rows.map((r) => this.mapReferral(r));
  }

  async act(id: string, dto: ActOnReferralDto, actorId: string, actorRole: Role) {
    const allowed: ReferralStatus[] = [
      ReferralStatus.ACCEPTED,
      ReferralStatus.REJECTED,
      ReferralStatus.COMPLETED,
    ];
    if (!allowed.includes(dto.status)) {
      throw new BadRequestException(`Status must be one of: ${allowed.join(', ')}`);
    }

    const referral = await this.prisma.referral.findUnique({ where: { id } });
    if (!referral) {
      throw new NotFoundException(`Referral ${id} not found`);
    }
    if (referral.status !== ReferralStatus.PENDING && referral.status !== ReferralStatus.ACCEPTED) {
      throw new BadRequestException(`Referral is already ${referral.status} — cannot act on it`);
    }

    const expectedRole = TARGET_ROLE_MAP[referral.target];
    if (actorRole !== expectedRole && actorRole !== Role.ADMIN) {
      throw new ForbiddenException(`Only ${expectedRole} can act on ${referral.target} referrals`);
    }

    const notifContent = this.buildNotifContent(dto.status, referral);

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
            areaEn: referral.departmentEn,
            areaAr: referral.departmentAr,
            referralId: referral.id,
          },
        });
        erCaseId = erCase.id;
      }

      return tx.referral.update({
        where: { id },
        data: {
          status: dto.status,
          decidedById: actorId,
          decidedAt: new Date(),
          responseNoteEn: this.crypto.sealField(dto.responseNoteEn),
          responseNoteAr: this.crypto.sealField(dto.responseNoteAr),
          ...(erCaseId ? { erCaseId } : {}),
        },
        include: referralInclude,
      });
    });

    await this.notifs
      .sendToUser(
        referral.senderId,
        NotifType.REFERRAL_UPDATED,
        notifContent.titleEn,
        notifContent.titleAr,
        notifContent.bodyEn,
        notifContent.bodyAr,
        {
          referralId: referral.id,
          patientId: referral.patientId,
          newStatus: dto.status,
          target: referral.target,
          responseNoteEn: this.crypto.sealField(dto.responseNoteEn),
          responseNoteAr: this.crypto.sealField(dto.responseNoteAr),
        },
      )
      .catch(() => undefined);

    const citizenUser = await this.prisma.user.findUnique({
      where: { patientId: referral.patientId },
      select: { id: true },
    });
    if (citizenUser) {
      const statusAr =
        dto.status === ReferralStatus.COMPLETED
          ? 'اكتمل تنفيذ'
          : dto.status === ReferralStatus.ACCEPTED
            ? 'تم قبول'
            : 'تحديث بخصوص';
      await this.notifs
        .sendToUser(
          citizenUser.id,
          NotifType.REFERRAL_UPDATED,
          notifContent.titleEn,
          notifContent.titleAr,
          `Your medical referral to ${referral.target} status changed to ${dto.status}.`,
          `${statusAr} طلب التحويل الطبي الخاص بك (${referral.reasonAr}).`,
          { referralId: referral.id, newStatus: dto.status, target: referral.target },
        )
        .catch(() => undefined);
    }

    return updated;
  }

  async cancel(id: string, user: AuthUser) {
    const referral = await this.prisma.referral.findUnique({ where: { id } });
    if (!referral) {
      throw new NotFoundException(`Referral ${id} not found`);
    }
    if (referral.senderId !== user.id && user.role !== Role.ADMIN) {
      throw new ForbiddenException('You can only cancel your own referrals');
    }
    if (referral.status !== ReferralStatus.PENDING) {
      throw new BadRequestException(
        `Only PENDING referrals can be cancelled — current status: ${referral.status}`,
      );
    }

    return this.prisma.referral.update({
      where: { id },
      data: { status: ReferralStatus.CANCELLED },
      include: referralInclude,
    });
  }

  private buildNotifContent(
    status: ReferralStatus,
    referral: Referral,
  ): { titleEn: string; titleAr: string; bodyEn: string; bodyAr: string } {
    const targetLabelEn: Record<ReferralTarget, string> = {
      HOSPITAL: 'Hospital',
      LAB: 'Laboratory',
      PHARMACY: 'Pharmacy',
    };
    const targetLabelAr: Record<ReferralTarget, string> = {
      HOSPITAL: 'المستشفى',
      LAB: 'المختبر',
      PHARMACY: 'الصيدلية',
    };

    const tEn = targetLabelEn[referral.target];
    const tAr = targetLabelAr[referral.target];

    switch (status) {
      case ReferralStatus.ACCEPTED:
        return {
          titleEn: 'Referral Accepted',
          titleAr: 'تم قبول الإحالة',
          bodyEn: `Your referral to the ${tEn} has been accepted.`,
          bodyAr: `تم قبول إحالتك إلى ${tAr}.`,
        };
      case ReferralStatus.REJECTED:
        return {
          titleEn: 'Referral Rejected',
          titleAr: 'تم رفض الإحالة',
          bodyEn: `Your referral to the ${tEn} has been rejected.`,
          bodyAr: `تم رفض إحالتك إلى ${tAr}.`,
        };
      case ReferralStatus.COMPLETED:
        return {
          titleEn: 'Referral Completed',
          titleAr: 'اكتملت الإحالة',
          bodyEn: `The ${tEn} has completed your referral request.`,
          bodyAr: `أكملت ${tAr} طلب إحالتك.`,
        };
      default:
        return {
          titleEn: 'Referral Updated',
          titleAr: 'تم تحديث الإحالة',
          bodyEn: `Your referral status changed to ${status}.`,
          bodyAr: `تغيّرت حالة إحالتك إلى ${status}.`,
        };
    }
  }
}
