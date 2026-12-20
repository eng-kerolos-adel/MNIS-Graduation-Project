import { Injectable } from '@nestjs/common';
import { CalibrationRecord, LabInstrument } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuthUser } from '../common/decorators';
import { FacilitiesService } from '../facilities/facilities.service';
import { assertFacilityRecord, facilityWhere } from '../facilities/facility-scope';
import {
  CreateCalibrationDto,
  CreateInstrumentDto,
  UpdateInstrumentDto,
} from './dto/lab-equipment.dto';

type InstrumentRow = LabInstrument & { calibrations: CalibrationRecord[] };

/**
 * A lab's analysers and their calibration (quality control) history. Status is derived from the
 * records: OUT_OF_SERVICE when deactivated, FAILED when the last calibration failed, OVERDUE when
 * the next calibration date has passed, NOT_CALIBRATED before the first one, otherwise ONLINE.
 */
@Injectable()
export class QcService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly facilities: FacilitiesService,
  ) {}

  async list(u: AuthUser) {
    const rows = await this.prisma.labInstrument.findMany({
      where: facilityWhere(u),
      include: { calibrations: { orderBy: { performedAt: 'desc' }, take: 5 } },
      orderBy: { nameEn: 'asc' },
    });
    return rows.map((r) => this.present(r));
  }

  async create(dto: CreateInstrumentDto, u: AuthUser) {
    const lab = await this.facilities.requireOwn(u, ['LAB', 'RADIOLOGY', 'HOSPITAL']);
    const created = await this.prisma.labInstrument.create({
      data: {
        nameEn: dto.nameEn.trim(),
        nameAr: dto.nameAr.trim(),
        serialNo: (dto.serialNo ?? dto.code)?.trim() || null,
        locationEn: dto.locationEn?.trim() || null,
        locationAr: dto.locationAr?.trim() || null,
        ...(dto.calibIntervalDays && { calibIntervalDays: dto.calibIntervalDays }),
        facilityId: lab.id,
      },
      include: { calibrations: true },
    });
    return this.present(created);
  }

  async update(id: string, dto: UpdateInstrumentDto, u: AuthUser) {
    assertFacilityRecord(
      await this.prisma.labInstrument.findUnique({ where: { id } }),
      u,
      'INSTRUMENT_NOT_FOUND',
    );
    const updated = await this.prisma.labInstrument.update({
      where: { id },
      data: dto,
      include: { calibrations: { orderBy: { performedAt: 'desc' }, take: 5 } },
    });
    return this.present(updated);
  }

  async calibrations(id: string, u: AuthUser) {
    assertFacilityRecord(
      await this.prisma.labInstrument.findUnique({ where: { id } }),
      u,
      'INSTRUMENT_NOT_FOUND',
    );
    return this.prisma.calibrationRecord.findMany({
      where: { instrumentId: id },
      orderBy: { performedAt: 'desc' },
      take: 200,
    });
  }

  async addCalibration(id: string, dto: CreateCalibrationDto, u: AuthUser) {
    const inst = assertFacilityRecord(
      await this.prisma.labInstrument.findUnique({ where: { id } }),
      u,
      'INSTRUMENT_NOT_FOUND',
    );
    const nextDueAt = new Date(Date.now() + inst.calibIntervalDays * 86_400_000);
    return this.prisma.calibrationRecord.create({
      data: {
        instrumentId: id,
        performedById: u.id,
        nextDueAt,
        result: dto.result,
        notes: dto.notes?.trim() || null,
      },
    });
  }

  private present(inst: InstrumentRow) {
    const last = inst.calibrations[0];
    const overdue = !!last && last.nextDueAt < new Date();
    const status = !inst.isActive
      ? 'OUT_OF_SERVICE'
      : !last
        ? 'NOT_CALIBRATED'
        : last.result === 'FAIL'
          ? 'FAILED'
          : overdue
            ? 'OVERDUE'
            : 'ONLINE';
    return {
      ...inst,
      code: inst.serialNo,
      status,
      isOverdue: overdue,
      lastCalibrated: last?.performedAt ?? null,
      lastCalibrationDate: last?.performedAt ?? null,
      nextCalibration: last?.nextDueAt ?? null,
      nextDueAt: last?.nextDueAt ?? null,
    };
  }
}
