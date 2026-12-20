import { Role } from '@prisma/client';
import { CryptoService } from '../../src/common/crypto.service';
import { AuthUser } from '../../src/common/decorators';
import { PrescriptionsService } from '../../src/prescriptions/prescriptions.service';

const pharmA: AuthUser = {
  id: 'ph-a',
  role: Role.PHARMACIST,
  patientId: null,
  mustChangePassword: false,
  phoneVerified: true,
  facilityId: 'pharm-a',
};
const citizen: AuthUser = {
  id: 'c',
  role: Role.PATIENT,
  patientId: 'pat-1',
  mustChangePassword: false,
  phoneVerified: true,
};

function setup(rx: Record<string, unknown>) {
  const state = {
    rx: {
      id: 'rx-1',
      code: 'RX-1',
      patientId: 'pat-1',
      status: 'SIGNED',
      pharmacyId: 'pharm-b',
      items: [],
      ...rx,
    },
  };
  const prisma = {
    prescription: {
      findUnique: jest.fn(async () => state.rx),
      findMany: jest.fn().mockResolvedValue([]),
      updateMany: jest.fn(async ({ data }) => {
        Object.assign(state.rx, data);
        return { count: 1 };
      }),
    },
    user: { findMany: jest.fn().mockResolvedValue([]) },
  };
  const notifs = {
    notifyFacilityStaff: jest.fn().mockResolvedValue([]),
    notifyRoles: jest.fn().mockResolvedValue([]),
  };
  const facilities = {
    requireReceiving: jest.fn().mockResolvedValue({ id: 'pharm-a', nameEn: 'A', nameAr: 'أ' }),
    requireOwn: jest
      .fn()
      .mockResolvedValue({ id: 'pharm-a', type: 'PHARMACY', nameEn: 'A', nameAr: 'أ' }),
  };
  const stock = { take: jest.fn(), suggest: jest.fn() };
  const svc = new PrescriptionsService(
    prisma as never,
    new CryptoService(),
    notifs as never,
    facilities as never,
    stock as never,
  );
  return { svc, prisma, notifs, facilities, state };
}

describe('Prescription pharmacy assignment', () => {
  it('another pharmacy cannot verify, dispense or reject it', async () => {
    const { svc } = setup({ pharmacyId: 'pharm-b' });
    await expect(svc.verify('rx-1', pharmA)).rejects.toThrow('RX_ASSIGNED_TO_OTHER_PHARMACY');
    await expect(
      svc.dispense('rx-1', { allocations: [{ itemId: 'i1', inventoryId: 'inv-1' }] }, pharmA),
    ).rejects.toThrow('RX_ASSIGNED_TO_OTHER_PHARMACY');
    await expect(svc.reject('rx-1', 'x', pharmA)).rejects.toThrow('RX_ASSIGNED_TO_OTHER_PHARMACY');
  });

  it('pharmacists list only their own and unassigned prescriptions', async () => {
    const { svc, prisma } = setup({});
    await svc.list(pharmA);
    expect(prisma.prescription.findMany.mock.calls[0][0].where.OR).toEqual([
      { pharmacyId: 'pharm-a' },
      { pharmacyId: null },
    ]);
  });

  it('the patient moves it to another pharmacy; a verified one goes back to be re-checked', async () => {
    const { svc, state, notifs, facilities } = setup({ status: 'VERIFIED', verifiedById: 'x' });
    jest.spyOn(svc as never, 'load').mockResolvedValue(state.rx as never);
    await svc.changePharmacy('rx-1', 'pharm-a', citizen);
    expect(facilities.requireReceiving).toHaveBeenCalledWith('pharm-a', ['PHARMACY']);
    expect(state.rx).toMatchObject({ pharmacyId: 'pharm-a', status: 'SIGNED', verifiedById: null });
    expect(notifs.notifyFacilityStaff).toHaveBeenCalledWith(
      'pharm-a',
      ['PHARMACIST'],
      expect.anything(),
      expect.any(String),
      expect.any(String),
      expect.any(String),
      expect.any(String),
      expect.any(Object),
    );
    expect(notifs.notifyFacilityStaff).toHaveBeenCalledWith(
      'pharm-b',
      ['PHARMACIST'],
      expect.anything(),
      expect.any(String),
      expect.any(String),
      expect.any(String),
      expect.any(String),
      expect.any(Object),
    );
  });

  it('cannot be changed after dispensing, or by another citizen', async () => {
    const dispensed = setup({ status: 'DISPENSED' });
    await expect(dispensed.svc.changePharmacy('rx-1', 'pharm-a', citizen)).rejects.toThrow(
      'RX_PHARMACY_LOCKED',
    );
    const other = setup({ patientId: 'someone-else' });
    await expect(other.svc.changePharmacy('rx-1', 'pharm-a', citizen)).rejects.toThrow(
      'RX_NOT_FOUND',
    );
  });
});
