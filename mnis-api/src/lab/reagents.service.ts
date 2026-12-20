import { Injectable } from '@nestjs/common';
import { Reagent } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuthUser } from '../common/decorators';
import { FacilitiesService } from '../facilities/facilities.service';
import { assertFacilityRecord, facilityWhere } from '../facilities/facility-scope';
import { CreateReagentDto, UpdateReagentDto } from './dto/lab-equipment.dto';

/** A lab's reagent stock (each lab manages only its own). */
@Injectable()
export class ReagentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly facilities: FacilitiesService,
  ) {}

  async list(u: AuthUser) {
    const rows = await this.prisma.reagent.findMany({
      where: facilityWhere(u),
      orderBy: [{ quantity: 'asc' }, { nameEn: 'asc' }],
      take: 1000,
    });
    return rows.map((r) => this.present(r));
  }

  async lowStock(u: AuthUser) {
    return (await this.list(u)).filter((r) => r.lowStock || r.expired);
  }

  async create(dto: CreateReagentDto, u: AuthUser) {
    const lab = await this.facilities.requireOwn(u, ['LAB', 'RADIOLOGY', 'HOSPITAL']);
    const expiry = dto.expiryDate ?? dto.expiresAt;
    const created = await this.prisma.reagent.create({
      data: {
        nameEn: dto.nameEn.trim(),
        nameAr: dto.nameAr.trim(),
        catalogNo: (dto.catalogNo ?? dto.code)?.trim() || null,
        quantity: dto.quantity,
        unit: dto.unit.trim(),
        ...(dto.lowStockAt !== undefined && { lowStockAt: dto.lowStockAt }),
        expiryDate: expiry ? new Date(expiry) : null,
        supplierEn: dto.supplierEn?.trim() || null,
        supplierAr: dto.supplierAr?.trim() || null,
        facilityId: lab.id,
      },
    });
    return this.present(created);
  }

  async update(id: string, dto: UpdateReagentDto, u: AuthUser) {
    assertFacilityRecord(
      await this.prisma.reagent.findUnique({ where: { id } }),
      u,
      'REAGENT_NOT_FOUND',
    );
    const updated = await this.prisma.reagent.update({
      where: { id },
      data: {
        ...(dto.quantity !== undefined && { quantity: dto.quantity }),
        ...(dto.lowStockAt !== undefined && { lowStockAt: dto.lowStockAt }),
        ...(dto.expiryDate !== undefined && { expiryDate: new Date(dto.expiryDate) }),
      },
    });
    return this.present(updated);
  }

  async remove(id: string, u: AuthUser) {
    assertFacilityRecord(
      await this.prisma.reagent.findUnique({ where: { id } }),
      u,
      'REAGENT_NOT_FOUND',
    );
    await this.prisma.reagent.delete({ where: { id } });
    return { ok: true };
  }

  private present(r: Reagent) {
    return {
      ...r,
      code: r.catalogNo,
      expiresAt: r.expiryDate,
      lowStock: r.quantity <= r.lowStockAt,
      expired: !!r.expiryDate && r.expiryDate <= new Date(),
    };
  }
}
