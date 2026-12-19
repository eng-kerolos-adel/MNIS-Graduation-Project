import { ForbiddenException } from '@nestjs/common';
import { Role } from '@prisma/client';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CryptoService, SEALED_PREFIX } from '../../src/common/crypto.service';
import { AuthUser } from '../../src/common/decorators';
import { CreateReferralDto } from '../../src/referrals/dto/referrals.dto';
import { ReferralsService, hasConsentedOpenReferral } from '../../src/referrals/referrals.service';

const HOSPITAL_A = 'fac-hospital-a';
const HOSPITAL_B = 'fac-hospital-b';
const doctor: AuthUser = {
  id: 'doc-1',
  role: Role.DOCTOR,
  patientId: null,
  mustChangePassword: false,
  phoneVerified: true,
  facilityId: 'clinic-1',
};
const staffA: AuthUser = {
  id: 'hs-a',
  role: Role.HOSPITAL_STAFF,
  patientId: null,
  mustChangePassword: false,
  phoneVerified: true,
  facilityId: HOSPITAL_A,
};
const staffB: AuthUser = { ...staffA, id: 'hs-b', facilityId: HOSPITAL_B };
const citizen: AuthUser = {
  id: 'cit-1',
  role: Role.PATIENT,
  patientId: 'pat-1',
  mustChangePassword: false,
  phoneVerified: true,
};

function makeReferral(over: Record<string, unknown> = {}) {
  return {
    id: 'ref-1',
    patientId: 'pat-1',
    senderId: doctor.id,
    target: 'HOSPITAL',
    urgency: 'ROUTINE',
    status: 'PENDING',
    reasonEn: 'r',
    reasonAr: 'r',
    departmentEn: null,
    departmentAr: null,
    erCaseId: null,
    targetFacilityId: HOSPITAL_A,
    consentAt: new Date(),
    consentRevokedAt: null,
    patient: { fullNameEn: 'Sara', fullNameAr: 'سارة' },
    targetFacility: { id: HOSPITAL_A, nameEn: 'A Hospital', nameAr: 'مستشفى أ' },
    targetDepartment: null,
    ...over,
  };
}

function setup(referral = makeReferral()) {
  const state = { referral: { ...referral } as Record<string, unknown> };
  const prisma: Record<string, any> = {
    patient: {
      findUnique: jest
        .fn()
        .mockResolvedValue({ id: 'pat-1', fullNameEn: 'Sara', fullNameAr: 'سارة' }),
      findUniqueOrThrow: jest.fn().mockResolvedValue({ id: 'pat-1' }),
    },
    facilityDepartment: { findFirst: jest.fn().mockResolvedValue(null) },
    referral: {
      create: jest.fn(
        async ({ data }) => (state.referral = { ...makeReferral(), ...data, id: 'ref-new' }),
      ),
      findUnique: jest.fn(async () => state.referral),
      findFirst: jest.fn(async () => state.referral),
      findUniqueOrThrow: jest.fn(async () => state.referral),
      findMany: jest.fn().mockResolvedValue([]),
      update: jest.fn(async ({ data }) => Object.assign(state.referral, data)),
      updateMany: jest.fn(async ({ where, data }) => {
        const statusOk =
          !where.status ||
          (typeof where.status === 'string'
            ? where.status === state.referral.status
            : where.status.in.includes(state.referral.status));
        if (!statusOk) return { count: 0 };
        Object.assign(state.referral, data);
        return { count: 1 };
      }),
    },
    labSample: { create: jest.fn(), findMany: jest.fn().mockResolvedValue([]) },
    erCase: { create: jest.fn().mockResolvedValue({ id: 'er-1' }) },
    prescription: { findMany: jest.fn().mockResolvedValue([]) },
    visit: { findMany: jest.fn().mockResolvedValue([]) },
    document: { findMany: jest.fn().mockResolvedValue([]) },
  };
  prisma.$transaction = jest.fn((cb: (tx: unknown) => unknown) => cb(prisma));
  const notifs = {
    notifyPatient: jest.fn().mockResolvedValue(undefined),
    notifyFacilityStaff: jest.fn().mockResolvedValue(undefined),
    sendToUser: jest.fn().mockResolvedValue(undefined),
  };
  const facilities = {
    requireReceiving: jest
      .fn()
      .mockResolvedValue({
        id: HOSPITAL_A,
        type: 'HOSPITAL',
        nameEn: 'A Hospital',
        nameAr: 'مستشفى أ',
        isActive: true,
      }),
  };
  const svc = new ReferralsService(
    prisma as never,
    notifs as never,
    new CryptoService(),
    facilities as never,
  );
  return { svc, prisma, notifs, facilities, state };
}

const createDto = (over: Partial<CreateReferralDto> = {}) =>
  ({
    patientId: '00000000-0000-4000-8000-000000000001',
    targetType: 'HOSPITAL',
    targetFacilityId: '00000000-0000-4000-8000-000000000002',
    patientConsent: true,
    urgency: 'ROUTINE',
    ...over,
  }) as CreateReferralDto;

describe('Referral creation', () => {
  it('requires the patient consent and a specific facility', async () => {
    const errors = await validate(
      plainToInstance(CreateReferralDto, {
        ...createDto(),
        patientConsent: false,
        targetFacilityId: undefined,
      }),
    );
    const props = errors.map((e) => e.property);
    expect(props).toEqual(expect.arrayContaining(['patientConsent', 'targetFacilityId']));
    expect(await validate(plainToInstance(CreateReferralDto, createDto()))).toHaveLength(0);
  });

  it('records consent, checks the facility type and notifies only that facility', async () => {
    const { svc, prisma, notifs, facilities } = setup();
    await svc.create(createDto(), doctor);
    expect(facilities.requireReceiving).toHaveBeenCalledWith(expect.any(String), ['HOSPITAL']);
    const data = prisma.referral.create.mock.calls[0][0].data;
    expect(data).toMatchObject({
      targetFacilityId: HOSPITAL_A,
      consentMethod: 'VERBAL_AT_CLINIC',
      consentRecordedById: doctor.id,
    });
    expect(data.consentAt).toBeInstanceOf(Date);
    expect(notifs.notifyFacilityStaff).toHaveBeenCalledWith(
      HOSPITAL_A,
      ['HOSPITAL_STAFF'],
      'NEW_REFERRAL',
      expect.any(String),
      expect.any(String),
      expect.any(String),
      expect.any(String),
      expect.any(Object),
    );
    expect(notifs.notifyPatient.mock.calls[0][7]).toContain('مستشفى أ'); // SMS text names the facility
  });

  it("lab referrals go to that lab's intake queue", async () => {
    const { svc, prisma, facilities } = setup();
    facilities.requireReceiving.mockResolvedValueOnce({
      id: 'lab-1',
      type: 'LAB',
      nameEn: 'L',
      nameAr: 'ل',
      isActive: true,
    });
    await svc.create(createDto({ targetType: 'LAB', testPanel: 'CBC' }), doctor);
    expect(facilities.requireReceiving).toHaveBeenCalledWith(expect.any(String), [
      'LAB',
      'RADIOLOGY',
    ]);
    expect(prisma.labSample.create.mock.calls[0][0].data.labFacilityId).toBe('lab-1');
  });
});

describe('Referral lifecycle', () => {
  it('follows PENDING → ACCEPTED → IN_PROGRESS → COMPLETED and seals the result', async () => {
    const { svc, state, notifs } = setup();
    await svc.act('ref-1', { status: 'ACCEPTED' }, staffA);
    expect(state.referral.acceptedAt).toBeInstanceOf(Date);
    await svc.act('ref-1', { status: 'IN_PROGRESS' }, staffA);
    expect(state.referral.startedAt).toBeInstanceOf(Date);
    await svc.act('ref-1', { status: 'COMPLETED', resultSummaryAr: 'تم تركيب دعامة' }, staffA);
    expect(state.referral.status).toBe('COMPLETED');
    expect(String(state.referral.resultSummaryAr).startsWith(SEALED_PREFIX)).toBe(true);
    expect(new CryptoService().openField(state.referral.resultSummaryAr as string)).toBe(
      'تم تركيب دعامة',
    );
    // the doctor hears about every step, the patient gets SMS only on decisions
    expect(notifs.sendToUser).toHaveBeenCalledTimes(3);
    const smsTexts = notifs.notifyPatient.mock.calls.map((c) => c[7]);
    expect(smsTexts.filter(Boolean)).toHaveLength(2);
  });

  it('refuses illegal jumps and completing without a result', async () => {
    const { svc } = setup();
    await expect(
      svc.act('ref-1', { status: 'COMPLETED', resultSummaryEn: 'x' }, staffA),
    ).rejects.toThrow('REFERRAL_INVALID_TRANSITION');
    await svc.act('ref-1', { status: 'ACCEPTED' }, staffA);
    await expect(svc.act('ref-1', { status: 'COMPLETED' }, staffA)).rejects.toThrow(
      'RESULT_SUMMARY_REQUIRED',
    );
  });

  it('only staff of the receiving facility, with the right role, can act', async () => {
    const { svc } = setup();
    await expect(svc.act('ref-1', { status: 'ACCEPTED' }, staffB)).rejects.toThrow(
      'REFERRAL_OTHER_FACILITY',
    );
    await expect(
      svc.act('ref-1', { status: 'ACCEPTED' }, { ...staffA, role: Role.LAB_TECH }),
    ).rejects.toThrow('REFERRAL_WRONG_ROLE');
  });

  it('detects a concurrent change instead of overwriting it', async () => {
    const { svc, prisma } = setup();
    prisma.referral.updateMany.mockResolvedValueOnce({ count: 0 });
    await expect(svc.act('ref-1', { status: 'ACCEPTED' }, staffA)).rejects.toThrow(
      'REFERRAL_CHANGED_RETRY',
    );
  });
});

describe('Patient consent', () => {
  it('the patient can withdraw before execution, which cancels the referral', async () => {
    const { svc, state, notifs } = setup();
    await svc.withdrawConsent('ref-1', citizen);
    expect(state.referral.status).toBe('CANCELLED');
    expect(state.referral.consentRevokedAt).toBeInstanceOf(Date);
    expect(notifs.notifyFacilityStaff).toHaveBeenCalled();
    expect(notifs.sendToUser).toHaveBeenCalledWith(
      doctor.id,
      expect.anything(),
      expect.any(String),
      expect.any(String),
      expect.any(String),
      expect.any(String),
      expect.any(Object),
    );
  });

  it("cannot withdraw once in progress, or for someone else's referral", async () => {
    const inProgress = setup(makeReferral({ status: 'IN_PROGRESS' }));
    await expect(inProgress.svc.withdrawConsent('ref-1', citizen)).rejects.toThrow(
      'CONSENT_CANNOT_WITHDRAW',
    );
    const other = setup(makeReferral({ patientId: 'someone-else' }));
    await expect(other.svc.withdrawConsent('ref-1', citizen)).rejects.toThrow('REFERRAL_NOT_FOUND');
  });

  it('the receiving facility opens the file only while open and consented', async () => {
    const ok = setup();
    await expect(ok.svc.patientFile('ref-1', staffA)).resolves.toHaveProperty('patient');
    const revoked = setup(makeReferral({ consentRevokedAt: new Date() }));
    await expect(revoked.svc.patientFile('ref-1', staffA)).rejects.toThrow(ForbiddenException);
    const closed = setup(makeReferral({ status: 'COMPLETED' }));
    await expect(closed.svc.patientFile('ref-1', staffA)).rejects.toThrow('REFERRAL_CLOSED');
    await expect(ok.svc.patientFile('ref-1', staffB)).rejects.toThrow('REFERRAL_OTHER_FACILITY');
  });

  it('document access helper requires an open consented referral to that facility', async () => {
    const findFirst = jest.fn().mockResolvedValue({ id: 'ref-1' });
    await expect(
      hasConsentedOpenReferral({ referral: { findFirst } } as never, 'pat-1', HOSPITAL_A),
    ).resolves.toBe(true);
    expect(findFirst.mock.calls[0][0].where).toMatchObject({
      patientId: 'pat-1',
      targetFacilityId: HOSPITAL_A,
      consentRevokedAt: null,
    });
    await expect(
      hasConsentedOpenReferral({ referral: { findFirst } } as never, 'pat-1', null),
    ).resolves.toBe(false);
  });
});

describe('Facility scoping of lists', () => {
  it('receiving staff only list referrals for their facility (plus legacy unassigned)', async () => {
    const { svc, prisma } = setup();
    await svc.list(staffA);
    expect(prisma.referral.findMany.mock.calls[0][0].where).toEqual({
      target: 'HOSPITAL',
      OR: [{ targetFacilityId: HOSPITAL_A }, { targetFacilityId: null }],
    });
    await svc.list(doctor);
    expect(prisma.referral.findMany.mock.calls[1][0].where).toEqual({ senderId: doctor.id });
  });
});
