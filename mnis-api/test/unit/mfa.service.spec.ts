import { JwtService } from '@nestjs/jwt';
import { Role } from '@prisma/client';
import * as argon2 from 'argon2';
import { CryptoService } from '../../src/common/crypto.service';
import { MfaService } from '../../src/auth/mfa.service';

const PHONE = '+201012345678';
const now = () => Math.floor(Date.now() / 1000);

function setup(userOverrides: Record<string, unknown> = {}) {
  const crypto = new CryptoService();
  const user = {
    id: 'staff-1',
    role: Role.DOCTOR,
    isActive: true,
    mfaEnabled: true,
    mfaPhone: PHONE,
    mfaRecoveryCodes: [] as string[],
    lockedUntil: null,
    passwordHash: '',
    ...userOverrides,
  };
  const prisma = {
    user: {
      findUnique: jest.fn(async ({ where }: { where: { id?: string; mfaPhone?: string } }) =>
        where.id === user.id || where.mfaPhone === user.mfaPhone ? user : null,
      ),
      update: jest.fn(async ({ data }: { data: Record<string, unknown> }) =>
        Object.assign(user, data),
      ),
      updateMany: jest.fn(
        async ({
          where,
          data,
        }: {
          where: { mfaRecoveryCodes: { has: string } };
          data: Record<string, unknown>;
        }) => {
          if (!user.mfaRecoveryCodes.includes(where.mfaRecoveryCodes.has)) return { count: 0 };
          Object.assign(user, data);
          return { count: 1 };
        },
      ),
    },
  };
  const firebase = { verifyIdToken: jest.fn() };
  const authAudit = { record: jest.fn(), recordFailure: jest.fn() };
  const jwt = new JwtService();
  const svc = new MfaService(prisma as never, jwt, crypto, firebase as never, authAudit as never);
  const smsToken = (claims: Record<string, unknown> = {}) =>
    firebase.verifyIdToken.mockResolvedValueOnce({
      phone_number: PHONE,
      firebase: { sign_in_provider: 'phone' },
      auth_time: now(),
      ...claims,
    });
  return { svc, user, prisma, firebase, authAudit, jwt, smsToken };
}

describe('MfaService', () => {
  it('issues a challenge that is not a valid access token', async () => {
    const { svc, jwt } = setup();
    const c = await svc.createChallenge({ id: 'staff-1', mfaPhone: PHONE });
    expect(c.phoneMasked).toBe('+2010••••••78');
    await expect(
      jwt.verifyAsync(c.mfaToken, { secret: process.env.JWT_ACCESS_SECRET }),
    ).rejects.toThrow();
  });

  it('accepts a fresh SMS sign-in for the enrolled phone', async () => {
    const { svc, smsToken } = setup();
    const { mfaToken } = await svc.createChallenge({ id: 'staff-1', mfaPhone: PHONE });
    smsToken();
    await expect(svc.verifyChallenge(mfaToken, { firebaseIdToken: 't' })).resolves.toBe('staff-1');
  });

  it('rejects SMS proofs for another phone, old sign-ins, and non-phone providers', async () => {
    const { svc, smsToken, authAudit } = setup();
    const { mfaToken } = await svc.createChallenge({ id: 'staff-1', mfaPhone: PHONE });
    smsToken({ phone_number: '+201099999999' });
    await expect(svc.verifyChallenge(mfaToken, { firebaseIdToken: 't' })).rejects.toThrow(
      'INVALID_MFA_CODE',
    );
    expect(authAudit.recordFailure).toHaveBeenCalledWith('staff-1', 'MFA_SMS_FAILED', {});
    smsToken({ auth_time: now() - 3600 });
    await expect(svc.verifyChallenge(mfaToken, { firebaseIdToken: 't' })).rejects.toThrow(
      'MFA_SMS_EXPIRED',
    );
    smsToken({ firebase: { sign_in_provider: 'password' } });
    await expect(svc.verifyChallenge(mfaToken, { firebaseIdToken: 't' })).rejects.toThrow(
      'INVALID_FIREBASE_TOKEN',
    );
  });

  it('rejects forged, expired or foreign challenge tokens', async () => {
    const { svc, jwt } = setup();
    const forged = await jwt.signAsync({ sub: 'staff-1', typ: 'mfa' }, { secret: 'x'.repeat(40) });
    await expect(svc.verifyChallenge(forged, { recoveryCode: 'A' })).rejects.toThrow(
      'MFA_CHALLENGE_EXPIRED',
    );
    const accessLike = await jwt.signAsync(
      { sub: 'staff-1' },
      { secret: process.env.JWT_ACCESS_SECRET },
    );
    await expect(svc.verifyChallenge(accessLike, { recoveryCode: 'A' })).rejects.toThrow(
      'MFA_CHALLENGE_EXPIRED',
    );
  });

  it('refuses locked or deactivated accounts', async () => {
    const locked = setup({ lockedUntil: new Date(Date.now() + 60_000) });
    const c1 = await locked.svc.createChallenge({ id: 'staff-1', mfaPhone: PHONE });
    await expect(locked.svc.verifyChallenge(c1.mfaToken, { recoveryCode: 'X' })).rejects.toThrow(
      'INVALID_CREDENTIALS',
    );
    const inactive = setup({ isActive: false });
    const c2 = await inactive.svc.createChallenge({ id: 'staff-1', mfaPhone: PHONE });
    await expect(inactive.svc.verifyChallenge(c2.mfaToken, { recoveryCode: 'X' })).rejects.toThrow(
      'MFA_CHALLENGE_EXPIRED',
    );
  });

  it('enables 2FA with 8 one-time recovery codes, each usable once and stored only hashed', async () => {
    const { svc, user, smsToken } = setup({ mfaEnabled: false, mfaPhone: null });
    smsToken();
    const res = await svc.enable('staff-1', 't');
    expect(res.recoveryCodes).toHaveLength(8);
    expect(res.recoveryCodes[0]).toMatch(/^[A-Z2-9]{5}-[A-Z2-9]{5}$/);
    expect(user.mfaRecoveryCodes).not.toContain(res.recoveryCodes[0]);
    expect(user.mfaPhone).toBe(PHONE);

    const { mfaToken } = await svc.createChallenge({ id: 'staff-1', mfaPhone: PHONE });
    const typed = ` ${res.recoveryCodes[0].toLowerCase()} `; // normalised: case, spaces
    await expect(svc.verifyChallenge(mfaToken, { recoveryCode: typed })).resolves.toBe('staff-1');
    expect(user.mfaRecoveryCodes).toHaveLength(7);
    await expect(svc.verifyChallenge(mfaToken, { recoveryCode: typed })).rejects.toThrow(
      'INVALID_MFA_CODE',
    );
  });

  it('is staff only and requires the correct password to disable', async () => {
    const patient = setup({ role: Role.PATIENT });
    await expect(patient.svc.enable('staff-1', 't')).rejects.toThrow('MFA_STAFF_ONLY');

    const passwordHash = await argon2.hash('Correct#Pass1');
    const { svc, user } = setup({ passwordHash });
    await expect(svc.disable('staff-1', 'wrong')).rejects.toThrow('INVALID_CREDENTIALS');
    await expect(svc.disable('staff-1', 'Correct#Pass1')).resolves.toEqual({ enabled: false });
    expect(user.mfaEnabled).toBe(false);
    expect(user.mfaRecoveryCodes).toEqual([]);
  });

  it('does not let two accounts enrol the same phone', async () => {
    const { svc, smsToken } = setup();
    smsToken();
    await expect(svc.enable('another-staff', 't')).rejects.toThrow();
  });
});
