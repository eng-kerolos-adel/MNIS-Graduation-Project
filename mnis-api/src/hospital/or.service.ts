import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import { OrCase, Prisma, Role } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuthUser } from '../common/decorators';
import { CryptoService } from '../common/crypto.service';
import { FacilitiesService } from '../facilities/facilities.service';
import { assertFacilityRecord, facilityWhere } from '../facilities/facility-scope';
import { CreateOrCaseDto, UpdateOrCaseDto } from './dto/or.dto';
import { OR_ACTIVE, OR_TRANSITIONS } from './hospital.constants';

const caseInclude = {
  patient: { select: { mti: true, fullNameEn: true, fullNameAr: true } },
  bed: { select: { wardEn: true, bedNumber: true } },
} satisfies Prisma.OrCaseInclude;

type CaseRow = Prisma.OrCaseGetPayload<{ include: typeof caseInclude }>;

/** Operating theatre schedule of a hospital, with theatre and surgeon double-booking checks. */
@Injectable()
export class OrService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: CryptoService,
    private readonly facilities: FacilitiesService,
  ) {}

  async list(u: AuthUser, date?: string) {
    let range: Prisma.OrCaseWhereInput = {};
    if (date) {
      const start = new Date(date);
      start.setHours(0, 0, 0, 0);
      const end = new Date(start.getTime() + 86_400_000);
      range = { scheduledStart: { gte: start, lt: end } };
    }
    const cases = await this.prisma.orCase.findMany({
      where: { ...facilityWhere(u), ...range },
      include: caseInclude,
      orderBy: { scheduledStart: 'asc' },
      take: 500,
    });
    return this.present(cases);
  }

  async create(dto: CreateOrCaseDto, u: AuthUser) {
    const facility = await this.facilities.requireOwn(u, ['HOSPITAL']);
    const startRaw = dto.scheduledStart ?? dto.scheduledAt;
    if (!startRaw) throw new BadRequestException('SCHEDULED_START_REQUIRED');
    const start = new Date(startRaw);
    const end = dto.scheduledEnd
      ? new Date(dto.scheduledEnd)
      : dto.estimatedMins
        ? new Date(start.getTime() + dto.estimatedMins * 60_000)
        : null;
    if (!end) throw new BadRequestException('SCHEDULED_END_OR_DURATION_REQUIRED');
    if (start >= end) throw new BadRequestException('OR_END_BEFORE_START');
    if (start.getTime() < Date.now() - 5 * 60_000)
      throw new BadRequestException('OR_START_IN_PAST');
    const theater = (dto.theaterNo ?? dto.theaterCode)?.trim();
    if (!theater) throw new BadRequestException('THEATER_REQUIRED');

    const [surgeon, patient] = await Promise.all([
      this.prisma.user.findUnique({
        where: { id: dto.surgeonId },
        select: { role: true, isActive: true },
      }),
      this.prisma.patient.findUnique({ where: { id: dto.patientId }, select: { id: true } }),
    ]);
    if (!surgeon || surgeon.role !== Role.DOCTOR || !surgeon.isActive)
      throw new BadRequestException('SURGEON_NOT_FOUND');
    if (!patient) throw new BadRequestException('PATIENT_NOT_FOUND');
    if (dto.bedId) {
      const bed = await this.prisma.bed.findUnique({
        where: { id: dto.bedId },
        select: { facilityId: true },
      });
      if (!bed || bed.facilityId !== facility.id) throw new BadRequestException('BED_NOT_FOUND');
    }

    // Overlap: same theatre in this hospital, or the same surgeon anywhere, in an active case.
    const overlap = await this.prisma.orCase.findFirst({
      where: {
        status: { in: OR_ACTIVE },
        scheduledStart: { lt: end },
        scheduledEnd: { gt: start },
        OR: [{ facilityId: facility.id, theaterNo: theater }, { surgeonId: dto.surgeonId }],
      },
      select: { theaterNo: true, surgeonId: true },
    });
    if (overlap) {
      throw new ConflictException(
        overlap.surgeonId === dto.surgeonId ? 'SURGEON_DOUBLE_BOOKED' : 'THEATER_DOUBLE_BOOKED',
      );
    }

    const created = await this.prisma.orCase.create({
      data: {
        patientId: dto.patientId,
        surgeonId: dto.surgeonId,
        bedId: dto.bedId,
        procedureEn: dto.procedureEn.trim(),
        procedureAr: dto.procedureAr.trim(),
        theaterNo: theater,
        scheduledStart: start,
        scheduledEnd: end,
        anaesthesiaEn: dto.anaesthesiaEn?.trim() || null,
        anaesthesiaAr: dto.anaesthesiaAr?.trim() || null,
        notes: this.crypto.sealField(dto.notes),
        createdById: u.id,
        facilityId: facility.id,
      },
      include: caseInclude,
    });
    return (await this.present([created]))[0];
  }

  async update(id: string, dto: UpdateOrCaseDto, u: AuthUser) {
    const current = assertFacilityRecord(
      await this.prisma.orCase.findUnique({ where: { id } }),
      u,
      'OR_CASE_NOT_FOUND',
    );
    if (dto.status !== current.status && !OR_TRANSITIONS[current.status].includes(dto.status)) {
      throw new BadRequestException('OR_INVALID_TRANSITION');
    }
    const changed = await this.prisma.orCase.updateMany({
      where: { id, status: current.status },
      data: {
        status: dto.status,
        ...(dto.notes !== undefined && { notes: this.crypto.sealField(dto.notes) }),
      },
    });
    if (changed.count === 0) throw new ConflictException('OR_CASE_CHANGED_RETRY');
    const row = await this.prisma.orCase.findUniqueOrThrow({ where: { id }, include: caseInclude });
    return (await this.present([row]))[0];
  }

  /** Adds the surgeon's name and the fields the portal reads (theaterCode, scheduledAt). */
  private async present(cases: CaseRow[]) {
    const surgeonIds = [...new Set(cases.map((c) => c.surgeonId))];
    const surgeons = surgeonIds.length
      ? await this.prisma.user.findMany({
          where: { id: { in: surgeonIds } },
          select: { id: true, fullNameEn: true, fullNameAr: true },
        })
      : [];
    const byId = new Map(surgeons.map((s) => [s.id, s]));
    return cases.map((c: CaseRow & Partial<OrCase>) => ({
      ...c,
      theaterCode: c.theaterNo,
      scheduledAt: c.scheduledStart,
      surgeon: byId.get(c.surgeonId) ?? null,
    }));
  }
}
