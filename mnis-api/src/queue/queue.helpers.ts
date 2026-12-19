import { PATIENT_PUBLIC_SELECT } from '../patients/patient.select';

export const include = { patient: { select: PATIENT_PUBLIC_SELECT } };
