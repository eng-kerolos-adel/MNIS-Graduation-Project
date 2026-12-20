import { Role } from '@prisma/client';

export const STAFF_ROLES = [
  'DOCTOR',
  'PHARMACIST',
  'LAB_TECH',
  'HOSPITAL_STAFF',
  'EXECUTIVE',
  'RECEPTIONIST',
  'ADMIN',
] as const;

export const SELECT = {
  id: true,
  email: true,
  role: true,
  fullNameEn: true,
  fullNameAr: true,
  licenseNo: true,
  specialityEn: true,
  specialityAr: true,
  facilityEn: true,
  facilityAr: true,
  facilityId: true,
  governorate: true,
  city: true,
  district: true,
  addressEn: true,
  addressAr: true,
  latitude: true,
  longitude: true,
  isActive: true,
  mustChangePassword: true,
  failedLogins: true,
  lockedUntil: true,
  createdAt: true,
} as const;

interface BundleRole {
  role: Role;
  labelEn: string;
  labelAr: string;
}

/** Accounts a new facility starts with: the primary one, and the optional secondary one. */
export const BUNDLE_ROLES: Record<
  'CLINIC' | 'LAB' | 'HOSPITAL' | 'PHARMACY',
  { primary: (radiology: boolean) => BundleRole; secondary: (radiology: boolean) => BundleRole }
> = {
  CLINIC: {
    primary: () => ({ role: Role.DOCTOR, labelEn: 'Clinic Physician', labelAr: 'طبيب العيادة' }),
    secondary: () => ({
      role: Role.RECEPTIONIST,
      labelEn: 'Clinic Assistant',
      labelAr: 'مساعد العيادة',
    }),
  },
  LAB: {
    primary: (rad) =>
      rad
        ? { role: Role.LAB_TECH, labelEn: 'Radiology Reception', labelAr: 'استقبال مركز الأشعة' }
        : {
            role: Role.LAB_TECH,
            labelEn: 'Lab Reception & Intake',
            labelAr: 'استقبال وسحب العينات',
          },
    secondary: (rad) =>
      rad
        ? { role: Role.LAB_TECH, labelEn: 'Radiology Specialist', labelAr: 'أخصائي الأشعة' }
        : { role: Role.LAB_TECH, labelEn: 'Lab Specialist', labelAr: 'أخصائي التحاليل' },
  },
  PHARMACY: {
    primary: () => ({
      role: Role.PHARMACIST,
      labelEn: 'Chief Pharmacist',
      labelAr: 'الصيدلي المسؤول',
    }),
    secondary: () => ({
      role: Role.PHARMACIST,
      labelEn: 'Dispensing Pharmacist',
      labelAr: 'صيدلي الصرف',
    }),
  },
  HOSPITAL: {
    primary: () => ({
      role: Role.HOSPITAL_STAFF,
      labelEn: 'Hospital & ER Officer',
      labelAr: 'مسؤول الطوارئ والتشغيل',
    }),
    secondary: () => ({
      role: Role.DOCTOR,
      labelEn: 'Hospital Physician',
      labelAr: 'طبيب المستشفى',
    }),
  },
};
