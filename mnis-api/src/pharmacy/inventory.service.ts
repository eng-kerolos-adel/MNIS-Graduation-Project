import { BadRequestException, Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuthUser } from '../common/decorators';
import { FacilitiesService } from '../facilities/facilities.service';
import { assertFacilityRecord, facilityWhere } from '../facilities/facility-scope';
import { CreateDrugDto, UpdateDrugDto } from './dto/pharmacy.dto';

/** A pharmacy's own stock lines (each pharmacy sees and edits only its stock). */
@Injectable()
export class InventoryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly facilities: FacilitiesService,
  ) {}

  list(u: AuthUser) {
    return this.prisma.drugInventory.findMany({
      where: facilityWhere(u),
      orderBy: [{ quantity: 'asc' }, { nameEn: 'asc' }],
      take: 2000,
    });
  }

  async create(dto: CreateDrugDto, u: AuthUser) {
    const pharmacy = await this.facilities.requireOwn(u, ['PHARMACY']);
    const price = dto.unitCost ?? dto.unitPrice;
    if (price === undefined) throw new BadRequestException('UNIT_PRICE_REQUIRED');
    const dose = dto.dose?.trim();
    const nameEn = dto.nameEn.trim();
    const nameAr = dto.nameAr.trim();
    return this.prisma.drugInventory.create({
      data: {
        nameEn: dose && !nameEn.includes(dose) ? `${nameEn} ${dose}` : nameEn,
        nameAr: dose && !nameAr.includes(dose) ? `${nameAr} (${dose})` : nameAr,
        form: dto.form?.trim() || null,
        batchNo: dto.batchNo?.trim() || null,
        expiryDate: dto.expiryDate ? new Date(dto.expiryDate) : null,
        quantity: dto.quantity,
        reorderAt: dto.reorderAt,
        unitCost: price,
        facilityId: pharmacy.id,
      },
    });
  }

  async update(id: string, dto: UpdateDrugDto, u: AuthUser) {
    assertFacilityRecord(
      await this.prisma.drugInventory.findUnique({ where: { id } }),
      u,
      'STOCK_LINE_NOT_FOUND',
    );
    const { expiryDate, ...rest } = dto;
    return this.prisma.drugInventory.update({
      where: { id },
      data: { ...rest, ...(expiryDate !== undefined && { expiryDate: new Date(expiryDate) }) },
    });
  }
}
