import { Role } from '@prisma/client';
import {
  FACILITY_TYPES_FOR_TARGET,
  FacilitiesService,
  facilityTypeForStaff,
} from '../../src/facilities/facilities.service';

describe('facility types', () => {
  it('maps staff roles to the facility they work at', () => {
    expect(facilityTypeForStaff(Role.HOSPITAL_STAFF)).toBe('HOSPITAL');
    expect(facilityTypeForStaff(Role.PHARMACIST)).toBe('PHARMACY');
    expect(facilityTypeForStaff(Role.LAB_TECH, 'LAB_RECEPTION')).toBe('LAB');
    expect(facilityTypeForStaff(Role.LAB_TECH, 'RADIOLOGY_SPECIALIST')).toBe('RADIOLOGY');
    expect(facilityTypeForStaff(Role.LAB_TECH, null, 'RAD-EG-1')).toBe('RADIOLOGY');
    expect(facilityTypeForStaff(Role.DOCTOR)).toBe('CLINIC');
    expect(facilityTypeForStaff(Role.RECEPTIONIST, 'CLINIC_ASSISTANT')).toBe('CLINIC');
    expect(facilityTypeForStaff(Role.RECEPTIONIST)).toBeNull();
    expect(facilityTypeForStaff(Role.ADMIN)).toBeNull();
  });

  it('each referral kind only goes to facilities of that function', () => {
    expect(FACILITY_TYPES_FOR_TARGET.HOSPITAL).toEqual(['HOSPITAL']);
    expect(FACILITY_TYPES_FOR_TARGET.LAB).toEqual(['LAB', 'RADIOLOGY']);
    expect(FACILITY_TYPES_FOR_TARGET.PHARMACY).toEqual(['PHARMACY']);
  });
});

describe('FacilitiesService', () => {
  function setup(existing: { id: string } | null) {
    const prisma = {
      facility: {
        findFirst: jest.fn().mockResolvedValue(existing),
        findUnique: jest.fn(),
        create: jest.fn().mockResolvedValue({ id: 'new-fac' }),
      },
      user: { updateMany: jest.fn().mockResolvedValue({ count: 2 }) },
    };
    const cache = { clear: jest.fn() };
    return { svc: new FacilitiesService(prisma as never, cache as never), prisma, cache };
  }

  it('links staff to an existing facility by name, case-insensitively', async () => {
    const { svc, prisma, cache } = setup({ id: 'fac-1' });
    await expect(svc.linkStaffByName(' el-borg lab ', null, 'LAB')).resolves.toBe('fac-1');
    expect(prisma.facility.create).not.toHaveBeenCalled();
    expect(prisma.user.updateMany.mock.calls[0][0].where).toMatchObject({
      facilityId: null,
      facilityEn: { equals: 'el-borg lab', mode: 'insensitive' },
    });
    expect(cache.clear).toHaveBeenCalled();
  });

  it('creates the facility when it is new, and ignores accounts without a facility', async () => {
    const { svc, prisma } = setup(null);
    await expect(
      svc.linkStaffByName('New Pharmacy', 'صيدلية جديدة', 'PHARMACY', { governorate: 'CAIRO' }),
    ).resolves.toBe('new-fac');
    expect(prisma.facility.create.mock.calls[0][0].data).toMatchObject({
      type: 'PHARMACY',
      nameEn: 'New Pharmacy',
      nameAr: 'صيدلية جديدة',
      governorate: 'CAIRO',
    });
    await expect(svc.linkStaffByName('  ', null, 'PHARMACY')).resolves.toBeNull();
  });

  it('refuses facilities that are inactive or of the wrong type', async () => {
    const { svc, prisma } = setup(null);
    prisma.facility.findUnique.mockResolvedValueOnce({ id: 'f', type: 'LAB', isActive: true });
    await expect(svc.requireReceiving('f', ['HOSPITAL'])).rejects.toThrow('FACILITY_WRONG_TYPE');
    prisma.facility.findUnique.mockResolvedValueOnce({
      id: 'f',
      type: 'HOSPITAL',
      isActive: false,
    });
    await expect(svc.requireReceiving('f', ['HOSPITAL'])).rejects.toThrow('FACILITY_NOT_AVAILABLE');
  });
});
