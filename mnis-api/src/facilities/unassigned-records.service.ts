import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { FacilityType } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuthStateCache } from '../common/auth-state-cache';

/** Operational records that can exist without a facility (older data) and which facility types may own them. */
type Assignable = { label: { en: string; ar: string }; types: FacilityType[] };

export const ASSIGNABLE = {
  beds: { label: { en: 'Beds', ar: 'الأسرّة' }, types: ['HOSPITAL'] },
  bloodUnits: { label: { en: 'Blood units', ar: 'أكياس الدم' }, types: ['HOSPITAL'] },
  erCases: { label: { en: 'Emergency cases', ar: 'حالات الطوارئ' }, types: ['HOSPITAL'] },
  orCases: { label: { en: 'Operations', ar: 'العمليات الجراحية' }, types: ['HOSPITAL'] },
  drugInventory: { label: { en: 'Pharmacy stock', ar: 'مخزون الصيدلية' }, types: ['PHARMACY'] },
  pharmacyClaims: { label: { en: 'Insurance claims', ar: 'مطالبات التأمين' }, types: ['PHARMACY'] },
  pharmacySettlements: { label: { en: 'Settlements', ar: 'التسويات' }, types: ['PHARMACY'] },
  reagents: {
    label: { en: 'Lab reagents', ar: 'كواشف المعمل' },
    types: ['LAB', 'RADIOLOGY', 'HOSPITAL'],
  },
  labInstruments: {
    label: { en: 'Lab instruments', ar: 'أجهزة المعمل' },
    types: ['LAB', 'RADIOLOGY', 'HOSPITAL'],
  },
  radiologyUploads: {
    label: { en: 'Radiology images', ar: 'صور الأشعة' },
    types: ['RADIOLOGY', 'LAB', 'HOSPITAL'],
  },
  visits: { label: { en: 'Queue visits', ar: 'زيارات الطابور' }, types: ['CLINIC', 'HOSPITAL'] },
  appointments: {
    label: { en: 'Appointments', ar: 'المواعيد' },
    types: ['CLINIC', 'LAB', 'RADIOLOGY', 'HOSPITAL'],
  },
} satisfies Record<string, Assignable>;
export type AssignableKind = keyof typeof ASSIGNABLE;

/**
 * Lets an admin see and assign records created before facilities owned their data (or whose
 * owner could not be determined automatically). Until assigned, such records are visible only to
 * national roles, never to another facility's staff.
 */
@Injectable()
export class UnassignedRecordsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly authCache: AuthStateCache,
  ) {}

  private delegate(kind: AssignableKind) {
    const p = this.prisma;
    const map = {
      beds: p.bed,
      bloodUnits: p.bloodUnit,
      erCases: p.erCase,
      orCases: p.orCase,
      drugInventory: p.drugInventory,
      pharmacyClaims: p.pharmacyClaim,
      pharmacySettlements: p.pharmacySettlement,
      reagents: p.reagent,
      labInstruments: p.labInstrument,
      radiologyUploads: p.radiologyUpload,
      visits: p.visit,
      appointments: p.appointment,
    } as const;
    return map[kind] as unknown as {
      count(args: { where: { facilityId: null } }): Promise<number>;
      updateMany(args: {
        where: { facilityId: null };
        data: { facilityId: string };
      }): Promise<{ count: number }>;
    };
  }

  async summary() {
    const kinds = Object.keys(ASSIGNABLE) as AssignableKind[];
    const counts = await Promise.all(
      kinds.map((k) => this.delegate(k).count({ where: { facilityId: null } })),
    );
    const staffWithoutFacility = await this.prisma.user.count({
      where: {
        facilityId: null,
        role: { in: ['DOCTOR', 'PHARMACIST', 'LAB_TECH', 'HOSPITAL_STAFF', 'RECEPTIONIST'] },
      },
    });
    return {
      records: kinds
        .map((k, i) => ({
          kind: k,
          count: counts[i],
          labelEn: ASSIGNABLE[k].label.en,
          labelAr: ASSIGNABLE[k].label.ar,
          facilityTypes: ASSIGNABLE[k].types,
        }))
        .filter((r) => r.count > 0),
      staffWithoutFacility,
    };
  }

  /** Assigns every unassigned record of one kind to a facility of a compatible type. */
  async assign(facilityId: string, kind: string) {
    if (!(kind in ASSIGNABLE)) throw new BadRequestException('UNKNOWN_RECORD_KIND');
    const facility = await this.prisma.facility.findUnique({
      where: { id: facilityId },
      select: { type: true, isActive: true },
    });
    if (!facility || !facility.isActive) throw new NotFoundException('FACILITY_NOT_FOUND');
    if (!(ASSIGNABLE[kind as AssignableKind].types as FacilityType[]).includes(facility.type))
      throw new BadRequestException('FACILITY_WRONG_TYPE');
    const res = await this.delegate(kind as AssignableKind).updateMany({
      where: { facilityId: null },
      data: { facilityId },
    });
    this.authCache.clear();
    return { kind, assigned: res.count };
  }
}
