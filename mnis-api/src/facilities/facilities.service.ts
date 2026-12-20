import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { FacilityType, Prisma, ReferralTarget, Role } from '@prisma/client';
import { AuthStateCache } from '../common/auth-state-cache';
import { normalizeGovernorate } from '../common/egypt-geo.util';
import { LIST_LIMIT } from '../common/pagination';
import { PrismaService } from '../prisma/prisma.service';
import type { AuthUser } from '../common/decorators';
import { myFacilityId } from './facility-scope';
import {
  CreateFacilityDto,
  DepartmentDto,
  FacilityQueryDto,
  UpdateDepartmentDto,
  UpdateFacilityDto,
} from './dto/facilities.dto';

/** Which facility types may receive each kind of referral. */
export const FACILITY_TYPES_FOR_TARGET: Record<ReferralTarget, FacilityType[]> = {
  [ReferralTarget.HOSPITAL]: [FacilityType.HOSPITAL],
  [ReferralTarget.LAB]: [FacilityType.LAB, FacilityType.RADIOLOGY],
  [ReferralTarget.PHARMACY]: [FacilityType.PHARMACY],
};

/** The facility type a staff account belongs to, judged from its role (null = not facility staff). */
export function facilityTypeForStaff(
  role: Role,
  specialityEn?: string | null,
  licenseNo?: string | null,
): FacilityType | null {
  const spec = (specialityEn ?? '').toUpperCase();
  switch (role) {
    case Role.HOSPITAL_STAFF:
      return FacilityType.HOSPITAL;
    case Role.PHARMACIST:
      return FacilityType.PHARMACY;
    case Role.LAB_TECH:
      return spec.startsWith('RADIOLOGY') || (licenseNo ?? '').toUpperCase().startsWith('RAD-')
        ? FacilityType.RADIOLOGY
        : FacilityType.LAB;
    case Role.DOCTOR:
      return FacilityType.CLINIC;
    case Role.RECEPTIONIST:
      return spec === 'CLINIC_ASSISTANT' ? FacilityType.CLINIC : null;
    default:
      return null;
  }
}

const PUBLIC_SELECT = {
  id: true,
  type: true,
  nameEn: true,
  nameAr: true,
  governorate: true,
  city: true,
  district: true,
  addressEn: true,
  addressAr: true,
  latitude: true,
  longitude: true,
  phone: true,
  isActive: true,
  departments: {
    where: { isActive: true },
    select: { id: true, nameEn: true, nameAr: true },
    orderBy: { nameEn: 'asc' },
  },
} satisfies Prisma.FacilitySelect;

@Injectable()
export class FacilitiesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly authCache: AuthStateCache,
  ) {}

  list(q: FacilityQueryDto, canSeeInactive = false) {
    const term = q.q?.trim();
    const governorate = q.governorate ? normalizeGovernorate(q.governorate) : null;
    return this.prisma.facility.findMany({
      where: {
        ...(q.type ? { type: q.type } : {}),
        ...(governorate ? { governorate } : {}),
        ...(canSeeInactive && q.includeInactive ? {} : { isActive: true }),
        ...(term
          ? {
              OR: [
                { nameEn: { contains: term, mode: 'insensitive' } },
                { nameAr: { contains: term } },
                { city: { contains: term, mode: 'insensitive' } },
                { district: { contains: term, mode: 'insensitive' } },
              ],
            }
          : {}),
      },
      select: {
        ...PUBLIC_SELECT,
        ...(canSeeInactive ? { _count: { select: { staff: true } } } : {}),
      },
      orderBy: [{ governorate: 'asc' }, { nameEn: 'asc' }],
      take: LIST_LIMIT,
    });
  }

  async get(id: string) {
    const f = await this.prisma.facility.findUnique({ where: { id }, select: PUBLIC_SELECT });
    if (!f) throw new NotFoundException('FACILITY_NOT_FOUND');
    return f;
  }

  /** Loads an active facility and checks it can receive the given kind of referral/prescription. */
  async requireReceiving(id: string, allowed: FacilityType[]) {
    const f = await this.prisma.facility.findUnique({
      where: { id },
      select: { id: true, type: true, nameEn: true, nameAr: true, isActive: true },
    });
    if (!f || !f.isActive) throw new BadRequestException('FACILITY_NOT_AVAILABLE');
    if (!allowed.includes(f.type)) throw new BadRequestException('FACILITY_WRONG_TYPE');
    return f;
  }

  /**
   * The facility the staff member works at, checked to be active and of an allowed type
   * (e.g. only a HOSPITAL can add beds). 403 FACILITY_REQUIRED / FACILITY_WRONG_TYPE otherwise.
   */
  async requireOwn(u: AuthUser, allowed: FacilityType[]) {
    const id = myFacilityId(u);
    const f = await this.prisma.facility.findUnique({
      where: { id },
      select: {
        id: true,
        type: true,
        nameEn: true,
        nameAr: true,
        isActive: true,
        governorate: true,
      },
    });
    if (!f || !f.isActive) throw new ForbiddenException('FACILITY_REQUIRED');
    if (!allowed.includes(f.type)) throw new ForbiddenException('FACILITY_WRONG_TYPE');
    return f;
  }

  async create(dto: CreateFacilityDto) {
    try {
      return await this.prisma.facility.create({
        data: { ...dto, governorate: normalizeGovernorate(dto.governorate) ?? dto.governorate },
        select: PUBLIC_SELECT,
      });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002')
        throw new ConflictException('FACILITY_EXISTS');
      throw e;
    }
  }

  async update(id: string, dto: UpdateFacilityDto) {
    const before = await this.prisma.facility.findUnique({ where: { id } });
    if (!before) throw new NotFoundException('FACILITY_NOT_FOUND');
    const data = {
      ...dto,
      ...(dto.governorate
        ? { governorate: normalizeGovernorate(dto.governorate) ?? dto.governorate }
        : {}),
    };
    const updated = await this.prisma.$transaction(async (tx) => {
      const f = await tx.facility.update({ where: { id }, data, select: PUBLIC_SELECT });
      // Staff accounts keep showing the facility name; keep that text in step with a rename.
      if (dto.nameEn || dto.nameAr) {
        await tx.user.updateMany({
          where: { facilityId: id },
          data: { facilityEn: f.nameEn, facilityAr: f.nameAr },
        });
      }
      return f;
    });
    if (dto.isActive === false) this.authCache.clear();
    return updated;
  }

  async addDepartment(facilityId: string, dto: DepartmentDto) {
    const f = await this.prisma.facility.findUnique({ where: { id: facilityId } });
    if (!f) throw new NotFoundException('FACILITY_NOT_FOUND');
    if (f.type !== FacilityType.HOSPITAL)
      throw new BadRequestException('DEPARTMENTS_HOSPITAL_ONLY');
    try {
      return await this.prisma.facilityDepartment.create({
        data: { facilityId, nameEn: dto.nameEn.trim(), nameAr: dto.nameAr.trim() },
      });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002')
        throw new ConflictException('DEPARTMENT_EXISTS');
      throw e;
    }
  }

  async updateDepartment(id: string, dto: UpdateDepartmentDto) {
    const d = await this.prisma.facilityDepartment.findUnique({ where: { id } });
    if (!d) throw new NotFoundException('DEPARTMENT_NOT_FOUND');
    return this.prisma.facilityDepartment.update({ where: { id }, data: dto });
  }

  /**
   * Links staff accounts to the Facility named by their `facilityEn` text, creating the facility
   * when it does not exist yet. Called after staff accounts are created or renamed, so every
   * new account is attached to a real facility the same way the migration attached existing ones.
   */
  async linkStaffByName(
    facilityEn: string | null | undefined,
    facilityAr: string | null | undefined,
    type: FacilityType | null,
    location: Partial<
      Pick<
        Prisma.FacilityCreateInput,
        'governorate' | 'city' | 'district' | 'addressEn' | 'addressAr' | 'latitude' | 'longitude'
      >
    > = {},
  ): Promise<string | null> {
    const nameEn = facilityEn?.trim();
    if (!nameEn) return null;
    let facility = await this.prisma.facility.findFirst({
      where: { nameEn: { equals: nameEn, mode: 'insensitive' } },
      orderBy: { createdAt: 'asc' },
      select: { id: true },
    });
    if (!facility) {
      if (!type) return null;
      facility = await this.prisma.facility.create({
        data: {
          type,
          nameEn,
          nameAr: facilityAr?.trim() || nameEn,
          ...location,
        },
        select: { id: true },
      });
    }
    await this.prisma.user.updateMany({
      where: {
        facilityId: null,
        role: { not: Role.PATIENT },
        facilityEn: { equals: nameEn, mode: 'insensitive' },
      },
      data: { facilityId: facility.id },
    });
    this.authCache.clear();
    return facility.id;
  }
}
