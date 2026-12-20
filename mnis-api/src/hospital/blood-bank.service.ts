import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import { BloodUnit, BloodUnitStatus, Prisma } from '@prisma/client';
import { randomBytes } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { AuthUser } from '../common/decorators';
import { CryptoService } from '../common/crypto.service';
import { FacilitiesService } from '../facilities/facilities.service';
import { assertFacilityRecord, facilityWhere } from '../facilities/facility-scope';
import { BloodBankQueryDto, CreateBloodUnitDto, UpdateBloodUnitDto } from './dto/blood-bank.dto';

const TERMINAL: BloodUnitStatus[] = ['USED', 'DISCARDED', 'EXPIRED'];
const TRANSITIONS: Record<BloodUnitStatus, BloodUnitStatus[]> = {
  AVAILABLE: ['RESERVED', 'USED', 'DISCARDED'],
  RESERVED: ['AVAILABLE', 'USED', 'DISCARDED'],
  USED: [],
  DISCARDED: [],
  EXPIRED: [],
};

/** A hospital's blood bank. Expired units are reported as EXPIRED by date, never served as usable. */
@Injectable()
export class BloodBankService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: CryptoService,
    private readonly facilities: FacilitiesService,
  ) {}

  async list(u: AuthUser, q: BloodBankQueryDto) {
    await this.expireDue(u);
    const rows = await this.prisma.bloodUnit.findMany({
      where: {
        ...facilityWhere(u),
        ...(q.bloodType && { bloodType: q.bloodType }),
        ...(q.status && { status: q.status }),
      },
      orderBy: { expiresAt: 'asc' },
      take: 1000,
    });
    return rows.map((r) => this.present(r));
  }

  async summary(u: AuthUser) {
    await this.expireDue(u);
    const grouped = await this.prisma.bloodUnit.groupBy({
      by: ['bloodType', 'status'],
      where: facilityWhere(u),
      _count: { _all: true },
    });
    return grouped.map((g) => ({ bloodType: g.bloodType, status: g.status, count: g._count._all }));
  }

  async create(dto: CreateBloodUnitDto, u: AuthUser) {
    const facility = await this.facilities.requireOwn(u, ['HOSPITAL']);
    const expiresAt = new Date(dto.expiresAt);
    const collectedAt = dto.collectedAt ? new Date(dto.collectedAt) : new Date();
    if (expiresAt <= collectedAt) throw new BadRequestException('BLOOD_EXPIRY_BEFORE_COLLECTION');
    const unitCode = (dto.unitCode ?? dto.bagBarcode)?.trim() || this.newBagCode();
    try {
      const created = await this.prisma.bloodUnit.create({
        data: {
          bloodType: dto.bloodType,
          unitCode,
          component: dto.component ?? 'PACKED_RBC',
          volumeMl: dto.volumeMl ?? 450,
          donorName: dto.donorName?.trim() || null,
          donorNid: dto.donorNid ? this.crypto.encrypt(dto.donorNid) : null,
          notes: dto.notes?.trim() || null,
          collectedAt,
          expiresAt,
          facilityId: facility.id,
        },
      });
      return this.present(created);
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        throw new ConflictException('BLOOD_BAG_CODE_EXISTS');
      }
      throw e;
    }
  }

  async updateStatus(id: string, dto: UpdateBloodUnitDto, u: AuthUser) {
    const unit = assertFacilityRecord(
      await this.prisma.bloodUnit.findUnique({ where: { id } }),
      u,
      'BLOOD_UNIT_NOT_FOUND',
    );
    if (TERMINAL.includes(unit.status) || !TRANSITIONS[unit.status].includes(dto.status)) {
      throw new BadRequestException('INVALID_BLOOD_UNIT_STATE');
    }
    if (unit.expiresAt < new Date() && (dto.status === 'USED' || dto.status === 'RESERVED')) {
      throw new BadRequestException('BLOOD_UNIT_EXPIRED');
    }
    if (dto.status === 'USED') {
      if (!dto.usedForId) throw new BadRequestException('TRANSFUSION_PATIENT_REQUIRED');
      const patient = await this.prisma.patient.findUnique({
        where: { id: dto.usedForId },
        select: { id: true },
      });
      if (!patient) throw new BadRequestException('PATIENT_NOT_FOUND');
    }
    const now = new Date();
    const changed = await this.prisma.bloodUnit.updateMany({
      where: { id, status: unit.status },
      data: {
        status: dto.status,
        ...(dto.notes?.trim() && { notes: dto.notes.trim() }),
        ...(dto.status === 'USED' && { usedForId: dto.usedForId, usedAt: now }),
        ...(dto.status === 'DISCARDED' && { disposedAt: now }),
      },
    });
    if (changed.count === 0) throw new ConflictException('BLOOD_UNIT_CHANGED_RETRY');
    return this.present(await this.prisma.bloodUnit.findUniqueOrThrow({ where: { id } }));
  }

  /** Marks the user's units whose date has passed as EXPIRED (cheap, indexed). */
  private expireDue(u: AuthUser) {
    return this.prisma.bloodUnit.updateMany({
      where: {
        ...facilityWhere(u),
        status: { in: ['AVAILABLE', 'RESERVED'] },
        expiresAt: { lt: new Date() },
      },
      data: { status: 'EXPIRED' },
    });
  }

  private newBagCode() {
    const day = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    return `BB-${day}-${randomBytes(3).toString('hex').toUpperCase()}`;
  }

  /** Never returns the donor's national ID; keeps the field names the portal reads. */
  private present(unit: BloodUnit) {
    const { donorNid: _hidden, ...safe } = unit;
    return { ...safe, bagBarcode: unit.unitCode, hasDonorNid: Boolean(unit.donorNid) };
  }
}
