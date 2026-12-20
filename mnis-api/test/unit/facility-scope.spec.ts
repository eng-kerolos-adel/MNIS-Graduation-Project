import { Role } from '@prisma/client';
import {
  assertFacilityRecord,
  facilityWhere,
  myFacilityId,
} from '../../src/facilities/facility-scope';
import type { AuthUser } from '../../src/common/decorators';

const staff = (facilityId: string | null, role: Role = Role.HOSPITAL_STAFF): AuthUser => ({
  id: 'u',
  role,
  patientId: null,
  mustChangePassword: false,
  phoneVerified: true,
  facilityId,
});

describe('Facility scope', () => {
  it('staff see only their facility; national roles see all', () => {
    expect(facilityWhere(staff('h1'))).toEqual({ facilityId: 'h1' });
    expect(facilityWhere(staff(null, Role.ADMIN))).toEqual({});
    expect(facilityWhere(staff(null, Role.EXECUTIVE))).toEqual({});
  });

  it('staff without a facility cannot work on facility records', () => {
    expect(() => myFacilityId(staff(null))).toThrow('FACILITY_REQUIRED');
    expect(() => facilityWhere(staff(null))).toThrow('FACILITY_REQUIRED');
  });

  it("another facility's record is refused", () => {
    expect(assertFacilityRecord({ facilityId: 'h1' }, staff('h1'))).toEqual({ facilityId: 'h1' });
    expect(() => assertFacilityRecord({ facilityId: 'h2' }, staff('h1'))).toThrow('OTHER_FACILITY');
    expect(() => assertFacilityRecord({ facilityId: null }, staff('h1'))).toThrow('OTHER_FACILITY');
    expect(() => assertFacilityRecord(null, staff('h1'), 'BED_NOT_FOUND')).toThrow('BED_NOT_FOUND');
    expect(assertFacilityRecord({ facilityId: 'h2' }, staff(null, Role.ADMIN))).toEqual({
      facilityId: 'h2',
    });
  });
});
