import { ReferralTarget, Role } from '@prisma/client';
import { PATIENT_PUBLIC_SELECT } from '../patients/patient.select';

export const TARGET_ROLE_MAP: Record<ReferralTarget, Role> = {
  [ReferralTarget.HOSPITAL]: Role.HOSPITAL_STAFF,
  [ReferralTarget.LAB]: Role.LAB_TECH,
  [ReferralTarget.PHARMACY]: Role.PHARMACIST,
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
    },
  },
};
