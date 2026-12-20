import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { NotifType, Prisma, Role, VisitStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuthUser } from '../common/decorators';
import { FirebaseAdminService } from '../firebase/firebase-admin.service';
import { NotificationsService } from '../notifications/notifications.service';
import { isNational, myFacilityId } from '../facilities/facility-scope';
import { CreateTicketDto, UpdateVisitStatusDto } from './dto/queue.dto';
import { include } from './queue.helpers';
import { issueVisitTicket } from './visit-ticket';

const TRANSITIONS: Record<VisitStatus, VisitStatus[]> = {
  WAITING: ['IN_CONSULTATION', 'NO_SHOW'],
  IN_CONSULTATION: ['COMPLETED', 'NO_SHOW'],
  COMPLETED: [],
  NO_SHOW: [],
};

interface Clinic {
  facilityId: string;
  /** The doctor whose queue this is (null = the facility's shared queue, e.g. hospital staff). */
  doctorId: string | null;
}

const startOfToday = () => {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
};

/**
 * A clinic's walk-in queue. Every visit belongs to a facility; tickets are numbered per facility
 * per day. A doctor (or their clinic assistant) works the doctor's queue plus the facility's
 * unassigned visits; calling the next patient is atomic so two screens never call the same one.
 */
@Injectable()
export class QueueService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly firebase: FirebaseAdminService,
    private readonly notifs: NotificationsService,
  ) {}

  /** Today's visits plus any still open, emergencies first. */
  async list(u: AuthUser) {
    const clinic = await this.clinicOf(u);
    const rows = await this.prisma.visit.findMany({
      where: {
        facilityId: clinic.facilityId,
        ...(clinic.doctorId && { OR: [{ doctorId: clinic.doctorId }, { doctorId: null }] }),
        AND: [
          {
            OR: [
              { arrivedAt: { gte: startOfToday() } },
              { status: { in: ['WAITING', 'IN_CONSULTATION'] } },
            ],
          },
        ],
      },
      include,
      orderBy: [{ isEmergency: 'desc' }, { arrivedAt: 'asc' }],
      take: 300,
    });
    return this.withDoctors(rows);
  }

  async create(dto: CreateTicketDto, u: AuthUser) {
    const clinic = await this.clinicOf(u, dto.doctorId);
    const patient = await this.prisma.patient.findUnique({
      where: { id: dto.patientId },
      select: { id: true },
    });
    if (!patient) throw new BadRequestException('PATIENT_NOT_FOUND');

    const created = await issueVisitTicket(this.prisma, {
      patientId: dto.patientId,
      facilityId: clinic.facilityId,
      doctorId: clinic.doctorId,
      reasonEn: dto.reasonEn,
      reasonAr: dto.reasonAr,
      isEmergency: dto.isEmergency,
    });
    const [visit] = await this.withDoctors([created]);
    this.publish(visit.doctorId);
    if (visit.doctorId) {
      void this.notifs
        .sendToUser(
          visit.doctorId,
          NotifType.GENERAL,
          `${visit.isEmergency ? '🚨 Emergency' : 'New'} Patient in Clinic Queue (${visit.ticketNo})`,
          `${visit.isEmergency ? '🚨 حالة طارئة' : 'مريض جديد'} في طابور العيادة (${visit.ticketNo})`,
          `${visit.patient?.fullNameEn ?? 'Patient'} checked in: ${visit.reasonEn}`,
          `${visit.patient?.fullNameAr ?? 'المواطن'} في انتظار الكشف: ${visit.reasonAr}`,
          {
            category: 'CLINIC_QUEUE',
            visitId: visit.id,
            ticketNo: visit.ticketNo,
            href: '/doctor/consultation',
            severity: visit.isEmergency ? 'CRITICAL' : 'INFO',
          },
        )
        .catch(() => undefined);
    }
    return visit;
  }

  /** Calls the next waiting patient (emergencies first, then arrival order) for this doctor's room. */
  async callNext(u: AuthUser, explicitDoctorId?: string) {
    const clinic = await this.clinicOf(u, explicitDoctorId);
    const doctorId = clinic.doctorId;
    if (!doctorId) throw new BadRequestException('DOCTOR_REQUIRED');
    for (let attempt = 0; attempt < 3; attempt++) {
      const next = await this.prisma.visit.findFirst({
        where: {
          facilityId: clinic.facilityId,
          status: 'WAITING',
          OR: [{ doctorId }, { doctorId: null }],
        },
        orderBy: [{ isEmergency: 'desc' }, { arrivedAt: 'asc' }],
      });
      if (!next) throw new NotFoundException('NO_PATIENTS_WAITING');
      const called = await this.prisma.$transaction(async (tx) => {
        const r = await tx.visit.updateMany({
          where: { id: next.id, status: 'WAITING' },
          data: { status: 'IN_CONSULTATION', doctorId, calledAt: new Date() },
        });
        if (r.count === 0) return false;
        // The doctor's previous patient is finished once the next one is called.
        await tx.visit.updateMany({
          where: { doctorId, status: 'IN_CONSULTATION', id: { not: next.id } },
          data: { status: 'COMPLETED', completedAt: new Date() },
        });
        return true;
      });
      if (!called) continue; // someone else called this patient first; try the next one
      const [visit] = await this.withDoctors([
        await this.prisma.visit.findUniqueOrThrow({ where: { id: next.id }, include }),
      ]);
      this.publish(doctorId);
      await this.notifyCalled(visit);
      return visit;
    }
    throw new ConflictException('QUEUE_BUSY_RETRY');
  }

  async setStatus(id: string, dto: UpdateVisitStatusDto, u: AuthUser) {
    const clinic = await this.clinicOf(u);
    const visit = await this.prisma.visit.findUnique({ where: { id } });
    if (!visit) throw new NotFoundException('VISIT_NOT_FOUND');
    if (visit.facilityId !== clinic.facilityId) throw new ForbiddenException('OTHER_FACILITY');
    if (dto.status !== visit.status && !TRANSITIONS[visit.status].includes(dto.status)) {
      throw new BadRequestException('VISIT_INVALID_TRANSITION');
    }
    const doctorId = visit.doctorId ?? clinic.doctorId;
    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      const r = await tx.visit.updateMany({
        where: { id, status: visit.status },
        data: {
          status: dto.status,
          doctorId,
          ...(dto.status === 'IN_CONSULTATION' && { calledAt: now }),
          ...(dto.status === 'COMPLETED' && { completedAt: now }),
          ...(dto.vitalsSummary?.trim() && { vitalsSummary: dto.vitalsSummary.trim() }),
        },
      });
      if (r.count === 0) throw new ConflictException('VISIT_CHANGED_RETRY');
      if (dto.status === 'IN_CONSULTATION' && doctorId) {
        await tx.visit.updateMany({
          where: { doctorId, status: 'IN_CONSULTATION', id: { not: id } },
          data: { status: 'COMPLETED', completedAt: now },
        });
      }
      if (dto.status === 'COMPLETED') {
        // A confirmed clinic appointment for this patient with this doctor is now fulfilled.
        const appt = await tx.appointment.findFirst({
          where: {
            patientId: visit.patientId,
            type: 'CLINIC',
            status: 'CONFIRMED',
            ...(doctorId && { doctorId }),
          },
          orderBy: [{ scheduledAt: 'asc' }],
          select: { id: true },
        });
        if (appt)
          await tx.appointment.update({ where: { id: appt.id }, data: { status: 'COMPLETED' } });
      }
    });
    const [updated] = await this.withDoctors([
      await this.prisma.visit.findUniqueOrThrow({ where: { id }, include }),
    ]);
    this.publish(updated.doctorId);
    return updated;
  }

  /** The facility and doctor queue the caller works on. */
  private async clinicOf(u: AuthUser, explicitDoctorId?: string): Promise<Clinic> {
    if (isNational(u)) throw new ForbiddenException('CLINIC_STAFF_ONLY');
    let doctorId: string | null = null;
    if (u.role === Role.DOCTOR) doctorId = u.id;
    else if (u.role === Role.RECEPTIONIST) {
      const me = await this.prisma.user.findUnique({
        where: { id: u.id },
        select: { assistsDoctorId: true },
      });
      doctorId = me?.assistsDoctorId ?? null;
    }
    if (explicitDoctorId && explicitDoctorId !== doctorId) {
      const doc = await this.prisma.user.findUnique({
        where: { id: explicitDoctorId },
        select: { role: true, isActive: true, facilityId: true },
      });
      if (!doc || doc.role !== Role.DOCTOR || !doc.isActive || doc.facilityId !== myFacilityId(u)) {
        throw new BadRequestException('DOCTOR_NOT_IN_FACILITY');
      }
      doctorId = explicitDoctorId;
    }
    return { facilityId: myFacilityId(u), doctorId };
  }

  private async withDoctors<T extends { doctorId: string | null }>(visits: T[]) {
    const ids = [...new Set(visits.map((v) => v.doctorId).filter((x): x is string => !!x))];
    const doctors = ids.length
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
    const byId = new Map(doctors.map((d) => [d.id, d]));
    return visits.map((v) => ({
      ...v,
      doctor: v.doctorId ? (byId.get(v.doctorId) ?? null) : null,
    }));
  }

  private async notifyCalled(
    visit: Prisma.VisitGetPayload<{ include: typeof include }> & {
      doctor: { fullNameEn: string; fullNameAr: string } | null;
    },
  ) {
    const citizen = await this.prisma.user.findUnique({
      where: { patientId: visit.patientId },
      select: { id: true },
    });
    if (!citizen) return;
    await this.notifs
      .sendToUser(
        citizen.id,
        NotifType.GENERAL,
        `It's your turn (${visit.ticketNo})`,
        `حان دورك (${visit.ticketNo})`,
        `Please proceed to ${visit.doctor?.fullNameEn ?? 'the doctor'}'s room.`,
        `يرجى التوجه إلى غرفة ${visit.doctor?.fullNameAr ?? 'الطبيب'}.`,
        { category: 'QUEUE_CALLED', visitId: visit.id, ticketNo: visit.ticketNo },
      )
      .catch(() => undefined);
  }

  /** Live counters for the doctor's queue screen (non-blocking). */
  private publish(doctorId: string | null | undefined) {
    if (!doctorId) return;
    void (async () => {
      const today = startOfToday();
      const [waiting, emergency, current, doctor] = await Promise.all([
        this.prisma.visit.count({
          where: { doctorId, status: 'WAITING', arrivedAt: { gte: today } },
        }),
        this.prisma.visit.count({
          where: { doctorId, status: 'WAITING', isEmergency: true, arrivedAt: { gte: today } },
        }),
        this.prisma.visit.findFirst({
          where: { doctorId, status: 'IN_CONSULTATION' },
          orderBy: { calledAt: 'desc' },
          select: { ticketNo: true },
        }),
        this.prisma.user.findUnique({ where: { id: doctorId }, select: { facilityEn: true } }),
      ]);
      await this.firebase.syncLiveQueue(doctorId, doctor?.facilityEn, {
        currentTicketNo: current?.ticketNo ?? null,
        waitingCount: waiting,
        emergencyWaitingCount: emergency,
      });
    })().catch(() => undefined);
  }
}
