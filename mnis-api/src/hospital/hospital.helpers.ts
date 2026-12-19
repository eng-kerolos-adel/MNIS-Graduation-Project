import { PATIENT_PUBLIC_SELECT } from '../patients/patient.select';

export const erInclude = { patient: { select: PATIENT_PUBLIC_SELECT } };

export const bedInclude = { patient: { select: PATIENT_PUBLIC_SELECT } };
