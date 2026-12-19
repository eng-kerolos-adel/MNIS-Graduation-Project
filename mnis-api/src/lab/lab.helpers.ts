import { ResultFlag, SampleStatus } from '@prisma/client';
import { PATIENT_PUBLIC_SELECT } from '../patients/patient.select';

/** Forward-only workflow; rejection is allowed until verification. */
export const NEXT: Record<SampleStatus, SampleStatus[]> = {
  AWAITING_COLLECTION: ['IN_TRANSIT', 'RECEIVED', 'REJECTED'],
  IN_TRANSIT: ['RECEIVED', 'REJECTED'],
  RECEIVED: ['PROCESSING', 'REJECTED'],
  PROCESSING: ['REJECTED'], // RESULTS_ENTERED is only reachable via POST /results
  RESULTS_ENTERED: [], // VERIFIED only via POST /verify
  VERIFIED: [],
  REJECTED: [],
};

export function computeFlag(v: number, low: number, high: number): ResultFlag {
  if (v < low * 0.6 || v > high * 1.6) return 'CRITICAL';
  if (v < low) return 'LOW';
  if (v > high) return 'HIGH';
  return 'NORMAL';
}

export const include = { patient: { select: PATIENT_PUBLIC_SELECT }, results: true };
