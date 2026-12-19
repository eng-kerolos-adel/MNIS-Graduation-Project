import { ReferralStatus, ReferralTarget, Role } from '@prisma/client';
import { PATIENT_PUBLIC_SELECT } from '../patients/patient.select';

export const TARGET_ROLE_MAP: Record<ReferralTarget, Role> = {
  [ReferralTarget.HOSPITAL]: Role.HOSPITAL_STAFF,
  [ReferralTarget.LAB]: Role.LAB_TECH,
  [ReferralTarget.PHARMACY]: Role.PHARMACIST,
};

/** Allowed status changes by the receiving facility. */
export const REFERRAL_TRANSITIONS: Partial<Record<ReferralStatus, ReferralStatus[]>> = {
  [ReferralStatus.PENDING]: [ReferralStatus.ACCEPTED, ReferralStatus.REJECTED],
  [ReferralStatus.ACCEPTED]: [
    ReferralStatus.IN_PROGRESS,
    ReferralStatus.COMPLETED,
    ReferralStatus.REJECTED,
  ],
  [ReferralStatus.IN_PROGRESS]: [ReferralStatus.COMPLETED],
};

/** A referral the receiving facility is still working on (file access is allowed only then). */
export const OPEN_REFERRAL_STATUSES: ReferralStatus[] = [
  ReferralStatus.PENDING,
  ReferralStatus.ACCEPTED,
  ReferralStatus.IN_PROGRESS,
];

/** The patient may withdraw consent only before the referral is being carried out. */
export const WITHDRAWABLE_STATUSES: ReferralStatus[] = [
  ReferralStatus.PENDING,
  ReferralStatus.ACCEPTED,
];

const FACILITY_SELECT = {
  id: true,
  type: true,
  nameEn: true,
  nameAr: true,
  governorate: true,
  city: true,
  addressEn: true,
  addressAr: true,
  phone: true,
};

export const referralInclude = {
  patient: { select: PATIENT_PUBLIC_SELECT },
  sender: {
    select: {
      id: true,
      fullNameEn: true,
      fullNameAr: true,
      specialityEn: true,
      specialityAr: true,
      facilityEn: true,
      facilityAr: true,
    },
  },
  targetFacility: { select: FACILITY_SELECT },
  targetDepartment: { select: { id: true, nameEn: true, nameAr: true } },
};

/** What a citizen sees about their own referrals (no internal ids of staff, no patient block). */
export const patientReferralSelect = {
  id: true,
  target: true,
  urgency: true,
  status: true,
  reasonEn: true,
  reasonAr: true,
  testPanel: true,
  medicationEn: true,
  medicationAr: true,
  departmentEn: true,
  departmentAr: true,
  consentMethod: true,
  consentAt: true,
  consentRevokedAt: true,
  acceptedAt: true,
  startedAt: true,
  completedAt: true,
  responseNoteEn: true,
  responseNoteAr: true,
  resultSummaryEn: true,
  resultSummaryAr: true,
  createdAt: true,
  updatedAt: true,
  sender: {
    select: { fullNameEn: true, fullNameAr: true, specialityEn: true, specialityAr: true },
  },
  targetFacility: { select: FACILITY_SELECT },
  targetDepartment: { select: { nameEn: true, nameAr: true } },
};
