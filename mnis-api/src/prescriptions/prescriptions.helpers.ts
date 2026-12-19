import { PATIENT_PUBLIC_SELECT } from '../patients/patient.select';

export const PHARMACY_SELECT = {
  id: true,
  nameEn: true,
  nameAr: true,
  governorate: true,
  city: true,
  addressEn: true,
  addressAr: true,
  phone: true,
};

export const include = {
  items: true,
  patient: { select: PATIENT_PUBLIC_SELECT },
  pharmacy: { select: PHARMACY_SELECT },
};
