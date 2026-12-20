import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { Role } from '@prisma/client';
import type { AuthUser } from '../common/decorators';

/**
 * Facility isolation for operational records (beds, ER, OR, blood, stock, claims, lab
 * equipment, radiology, visits). Every such record carries a facilityId:
 *  - staff read and write only their own facility's records;
 *  - ADMIN and EXECUTIVE work nationally (dashboards, assigning records).
 * A staff account that is not linked to a facility cannot touch facility records at all.
 */
const NATIONAL_ROLES: readonly Role[] = [Role.ADMIN, Role.EXECUTIVE];

export function isNational(u: AuthUser): boolean {
  return NATIONAL_ROLES.includes(u.role);
}

/** The facility the staff member works at (403 FACILITY_REQUIRED when not linked to one). */
export function myFacilityId(u: AuthUser): string {
  if (!u.facilityId) throw new ForbiddenException('FACILITY_REQUIRED');
  return u.facilityId;
}

/** Prisma `where` fragment: national roles see everything, staff only their facility. */
export function facilityWhere(u: AuthUser): { facilityId?: string } {
  return isNational(u) ? {} : { facilityId: myFacilityId(u) };
}

/** Returns the record if the user may act on it: 404 when missing, 403 OTHER_FACILITY otherwise. */
export function assertFacilityRecord<T extends { facilityId: string | null }>(
  row: T | null,
  u: AuthUser,
  notFoundCode = 'NOT_FOUND',
): T {
  if (!row) throw new NotFoundException(notFoundCode);
  if (isNational(u)) return row;
  if (row.facilityId !== myFacilityId(u)) throw new ForbiddenException('OTHER_FACILITY');
  return row;
}
