import { ErStatus, OrCaseStatus } from '@prisma/client';
import { PATIENT_PUBLIC_SELECT } from '../patients/patient.select';

export const patientInclude = { patient: { select: PATIENT_PUBLIC_SELECT } };

/** ER steps. ADMITTED is reached only through the admit endpoint (it also claims a bed). */
export const ER_TRANSITIONS: Record<ErStatus, ErStatus[]> = {
  TRIAGE: ['IN_TREATMENT', 'AWAITING_BED', 'DISCHARGED', 'REFERRED'],
  IN_TREATMENT: ['AWAITING_BED', 'DISCHARGED', 'REFERRED'],
  AWAITING_BED: ['IN_TREATMENT', 'DISCHARGED', 'REFERRED'],
  ADMITTED: [],
  DISCHARGED: [],
  REFERRED: [],
};
export const ER_OPEN: ErStatus[] = ['TRIAGE', 'IN_TREATMENT', 'AWAITING_BED'];

export const OR_TRANSITIONS: Record<OrCaseStatus, OrCaseStatus[]> = {
  SCHEDULED: ['IN_PROGRESS', 'POSTPONED', 'CANCELLED'],
  POSTPONED: ['SCHEDULED', 'CANCELLED'],
  IN_PROGRESS: ['COMPLETED'],
  COMPLETED: [],
  CANCELLED: [],
};
/** Cases that occupy a theatre or a surgeon (used for double-booking checks). */
export const OR_ACTIVE: OrCaseStatus[] = ['SCHEDULED', 'IN_PROGRESS'];
