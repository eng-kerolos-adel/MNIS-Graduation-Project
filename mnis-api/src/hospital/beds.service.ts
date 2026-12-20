import { BadRequestException, Injectable } from '@nestjs/common';
import { BedStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuthUser } from '../common/decorators';
import { FacilitiesService } from '../facilities/facilities.service';
import { assertFacilityRecord, facilityWhere } from '../facilities/facility-scope';
import { CreateBedDto, UpdateBedDto } from './dto/hospital.dto';
import { patientInclude } from './hospital.constants';
import { LiveErService } from './live-er.service';

/** A hospital's beds: each hospital manages only its own. */
@Injectable()
export class BedsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly facilities: FacilitiesService,
    private readonly live: LiveErService,
  ) {}

  list(u: AuthUser) {
    return this.prisma.bed.findMany({
      where: facilityWhere(u),
      include: patientInclude,
      orderBy: [{ wardEn: 'asc' }, { bedNumber: 'asc' }],
    });
  }

  async create(dto: CreateBedDto, u: AuthUser) {
    const facility = await this.facilities.requireOwn(u, ['HOSPITAL']);
    const bed = await this.prisma.bed.create({
      data: {
        wardEn: dto.wardEn.trim(),
        wardAr: dto.wardAr.trim(),
        bedNumber: dto.bedNumber.trim(),
        facilityId: facility.id,
      },
      include: patientInclude,
    });
    this.live.publish(facility.id);
    return bed;
  }

  async update(id: string, dto: UpdateBedDto, u: AuthUser) {
    assertFacilityRecord(await this.prisma.bed.findUnique({ where: { id } }), u, 'BED_NOT_FOUND');
    return this.prisma.bed.update({
      where: { id },
      data: {
        ...(dto.wardEn && { wardEn: dto.wardEn.trim() }),
        ...(dto.wardAr && { wardAr: dto.wardAr.trim() }),
        ...(dto.bedNumber && { bedNumber: dto.bedNumber.trim() }),
      },
      include: patientInclude,
    });
  }

  /** Any status except OCCUPIED (a bed is occupied only by admitting a patient). Changing away releases the patient. */
  async setStatus(id: string, status: BedStatus, u: AuthUser) {
    if (status === 'OCCUPIED') throw new BadRequestException('USE_ADMIT_ENDPOINT_TO_OCCUPY');
    const bed = assertFacilityRecord(
      await this.prisma.bed.findUnique({ where: { id } }),
      u,
      'BED_NOT_FOUND',
    );
    const updated = await this.prisma.bed.update({
      where: { id },
      data: { status, patientId: null, acuity: null, admittedAt: null },
      include: patientInclude,
    });
    this.live.publish(bed.facilityId);
    return updated;
  }
}
