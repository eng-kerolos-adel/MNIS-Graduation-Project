import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import { ErStatus, NotifType } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuthUser } from '../common/decorators';
import { NotificationsService } from '../notifications/notifications.service';
import { FacilitiesService } from '../facilities/facilities.service';
import { assertFacilityRecord, facilityWhere } from '../facilities/facility-scope';
import { ErIntakeDto } from './dto/hospital.dto';
import { ER_OPEN, ER_TRANSITIONS, patientInclude } from './hospital.constants';
import { LiveErService } from './live-er.service';

const CLOSED_VISIBLE_HOURS = 24;

/** Emergency department: intake, triage steps and admission to a bed of the same hospital. */
@Injectable()
export class ErService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly facilities: FacilitiesService,
    private readonly notifs: NotificationsService,
    private readonly live: LiveErService,
  ) {}

  /** Open cases plus those closed in the last 24 hours, most urgent first. */
  list(u: AuthUser) {
    const since = new Date(Date.now() - CLOSED_VISIBLE_HOURS * 3_600_000);
    return this.prisma.erCase.findMany({
      where: {
        ...facilityWhere(u),
        OR: [{ status: { in: ER_OPEN } }, { arrivedAt: { gte: since } }],
      },
      include: patientInclude,
      orderBy: [{ acuity: 'asc' }, { arrivedAt: 'asc' }],
      take: 300,
    });
  }

  async intake(dto: ErIntakeDto, u: AuthUser) {
    const facility = await this.facilities.requireOwn(u, ['HOSPITAL']);
    const patient = await this.prisma.patient.findUnique({
      where: { id: dto.patientId },
      select: { id: true },
    });
    if (!patient) throw new BadRequestException('PATIENT_NOT_FOUND');
    const { vitals, ...rest } = dto;
    const created = await this.prisma.erCase.create({
      data: { ...rest, vitals: (vitals ?? {}) as object, facilityId: facility.id },
      include: patientInclude,
    });
    this.live.publish(facility.id);
    return created;
  }

  async setStatus(id: string, status: ErStatus, u: AuthUser) {
    const current = assertFacilityRecord(
      await this.prisma.erCase.findUnique({ where: { id } }),
      u,
      'ER_CASE_NOT_FOUND',
    );
    if (status === 'ADMITTED') throw new BadRequestException('USE_ADMIT_ENDPOINT');
    if (!ER_TRANSITIONS[current.status].includes(status)) {
      throw new BadRequestException('ER_INVALID_TRANSITION');
    }
    const changed = await this.prisma.erCase.updateMany({
      where: { id, status: current.status },
      data: { status },
    });
    if (changed.count === 0) throw new ConflictException('ER_CASE_CHANGED_RETRY');
    this.live.publish(current.facilityId);
    return this.prisma.erCase.findUniqueOrThrow({ where: { id }, include: patientInclude });
  }

  /**
   * Admits an ER patient to an available bed of the same hospital. Atomic: the case flips only
   * if still open and the bed only if still AVAILABLE, so two nurses can never double-assign.
   * A referral that brought the patient moves to IN_PROGRESS (the hospital completes it later
   * with a result).
   */
  async admit(id: string, bedId: string, u: AuthUser) {
    const admitted = await this.prisma.$transaction(async (tx) => {
      const c = assertFacilityRecord(
        await tx.erCase.findUnique({ where: { id } }),
        u,
        'ER_CASE_NOT_FOUND',
      );
      if (!ER_OPEN.includes(c.status)) throw new BadRequestException('ER_CASE_ALREADY_CLOSED');
      const flipped = await tx.erCase.updateMany({
        where: { id, status: { in: ER_OPEN } },
        data: { status: 'ADMITTED' },
      });
      if (flipped.count === 0) throw new BadRequestException('ER_CASE_ALREADY_CLOSED');

      const claimed = await tx.bed.updateMany({
        where: { id: bedId, facilityId: c.facilityId, status: 'AVAILABLE' },
        data: {
          status: 'OCCUPIED',
          patientId: c.patientId,
          acuity: c.acuity,
          admittedAt: new Date(),
        },
      });
      if (claimed.count === 0) throw new BadRequestException('BED_NOT_AVAILABLE');

      if (c.referralId) {
        const ref = await tx.referral.findUnique({ where: { id: c.referralId } });
        if (ref && (ref.status === 'PENDING' || ref.status === 'ACCEPTED')) {
          const now = new Date();
          await tx.referral.update({
            where: { id: ref.id },
            data: {
              status: 'IN_PROGRESS',
              acceptedAt: ref.acceptedAt ?? now,
              startedAt: now,
              decidedAt: ref.decidedAt ?? now,
            },
          });
        }
      }
      return tx.erCase.findUniqueOrThrow({ where: { id }, include: patientInclude });
    });

    const [bed, citizen] = await Promise.all([
      this.prisma.bed.findUnique({ where: { id: bedId } }),
      this.prisma.user.findUnique({
        where: { patientId: admitted.patientId },
        select: { id: true },
      }),
    ]);
    if (citizen && bed) {
      await this.notifs.sendToUser(
        citizen.id,
        NotifType.GENERAL,
        'Hospital Bed Assigned',
        'تم تخصيص سرير إقامة لك بالمستشفى',
        `You have been admitted to ${bed.wardEn} — Bed ${bed.bedNumber}.`,
        `تم قبول دخولك وتخصيص سرير رقم (${bed.bedNumber}) في قسم (${bed.wardAr}).`,
        { bedId: bed.id, bedNumber: bed.bedNumber },
      );
    }
    this.live.publish(admitted.facilityId);
    return admitted;
  }
}
