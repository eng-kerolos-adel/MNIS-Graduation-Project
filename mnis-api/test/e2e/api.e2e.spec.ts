import { JwtService } from '@nestjs/jwt';
import { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import * as argon2 from 'argon2';
import { createHash } from 'crypto';
import request from 'supertest';
import { AppModule } from '../../src/app.module';
import { AuditWriter } from '../../src/common/audit-writer.service';
import { configureApp } from '../../src/configure-app';
import { PrismaService } from '../../src/prisma/prisma.service';
import { createFakePrisma, fakeUser } from './fake-prisma';

const PASSWORD = 'Str0ng#Pass-e2e';
const RECOVERY = 'ABCDE-FGH23';
const hashRecovery = (c: string) =>
  createHash('sha256')
    .update(c.replace(/[^A-Z0-9]/g, ''))
    .digest('hex');

describe('MNIS API (e2e, in-memory database)', () => {
  let app: NestExpressApplication;
  const prisma = createFakePrisma();
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    const passwordHash = await argon2.hash(PASSWORD);
    prisma.users.push(
      fakeUser({ id: 'doc-1', email: 'doctor@mnis.test', role: 'DOCTOR', passwordHash }),
      fakeUser({ id: 'admin-1', email: 'admin@mnis.test', role: 'ADMIN', passwordHash }),
      fakeUser({
        id: 'mfa-1',
        email: 'mfa@mnis.test',
        role: 'PHARMACIST',
        passwordHash,
        mfaEnabled: true,
        mfaPhone: '+201012345678',
        mfaRecoveryCodes: [hashRecovery(RECOVERY)],
      }),
    );
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PrismaService)
      .useValue(prisma)
      .compile();
    app = moduleRef.createNestApplication<NestExpressApplication>({ logger: false });
    configureApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app?.close();
  });

  const login = (identifier: string, password = PASSWORD) =>
    http().post('/v1/auth/login').send({ identifier, password });

  it('GET /health is public', async () => {
    await http().get('/health').expect(200, { status: 'ok' });
  });

  it('sets security headers', async () => {
    const res = await http().get('/health');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-powered-by']).toBeUndefined();
  });

  it('rejects unknown and wrong-password logins with the same error', async () => {
    const a = await login('nobody@mnis.test').expect(401);
    const b = await login('doctor@mnis.test', 'wrong-password').expect(401);
    expect(a.body.message).toBe('INVALID_CREDENTIALS');
    expect(b.body.message).toBe('INVALID_CREDENTIALS');
    expect(prisma.users.find((u) => u.id === 'doc-1')!.failedLogins).toBe(1);
  });

  it('validates request bodies', async () => {
    await http().post('/v1/auth/login').send({ identifier: 'x' }).expect(400);
    await http()
      .post('/v1/auth/login')
      .send({ identifier: 'x', password: 'y', extra: 1 })
      .expect(400);
  });

  it('protects private routes', async () => {
    await http().get('/v1/auth/me').expect(401);
    await http().get('/v1/auth/me').set('Authorization', 'Bearer not-a-token').expect(401);
  });

  it('logs in, resets the failure counter and serves the profile', async () => {
    const res = await login('DOCTOR@mnis.test').expect(200);
    expect(res.body.accessToken).toEqual(expect.any(String));
    expect(res.body.refreshToken).toEqual(expect.any(String));
    expect(res.body.user).toMatchObject({ id: 'doc-1', role: 'DOCTOR' });
    expect(prisma.users.find((u) => u.id === 'doc-1')!.failedLogins).toBe(0);
    const me = await http()
      .get('/v1/auth/me')
      .set('Authorization', `Bearer ${res.body.accessToken}`)
      .expect(200);
    expect(me.body).toMatchObject({ id: 'doc-1', phoneVerified: true });
  });

  it('enforces roles (doctor cannot open admin routes, admin can)', async () => {
    const doc = await login('doctor@mnis.test').expect(200);
    await http()
      .get('/v1/admin/users')
      .set('Authorization', `Bearer ${doc.body.accessToken}`)
      .expect(403);
    const admin = await login('admin@mnis.test').expect(200);
    await http()
      .get('/v1/admin/users')
      .set('Authorization', `Bearer ${admin.body.accessToken}`)
      .expect(200);
    await http()
      .get('/v1/admin/users/audit-logs?limit=9999')
      .set('Authorization', `Bearer ${admin.body.accessToken}`)
      .expect(400);
  });

  it('2FA: password only yields a challenge that cannot be used as a session', async () => {
    const res = await login('mfa@mnis.test').expect(200);
    expect(res.body).toMatchObject({
      mfaRequired: true,
      method: 'SMS',
      phoneMasked: '+2010••••••78',
    });
    expect(res.body.accessToken).toBeUndefined();
    expect(res.headers['set-cookie']).toBeUndefined();
    await http().get('/v1/auth/me').set('Authorization', `Bearer ${res.body.mfaToken}`).expect(401);
  });

  it('2FA: a wrong code fails, a recovery code completes the login exactly once', async () => {
    const { body } = await login('mfa@mnis.test').expect(200);
    const bad = await http()
      .post('/v1/auth/mfa/verify')
      .send({ mfaToken: body.mfaToken, recoveryCode: 'ZZZZZ-ZZZZZ' })
      .expect(401);
    expect(bad.body.message).toBe('INVALID_MFA_CODE');

    const ok = await http()
      .post('/v1/auth/mfa/verify')
      .send({ mfaToken: body.mfaToken, recoveryCode: RECOVERY.toLowerCase() })
      .expect(200);
    expect(ok.body.user).toMatchObject({ id: 'mfa-1' });
    await http()
      .get('/v1/auth/me')
      .set('Authorization', `Bearer ${ok.body.accessToken}`)
      .expect(200);

    await http()
      .post('/v1/auth/mfa/verify')
      .send({ mfaToken: body.mfaToken, recoveryCode: RECOVERY })
      .expect(401);
  });

  it('2FA: an expired or forged challenge is refused', async () => {
    // Malformed input is rejected by validation; a well-formed token signed with another key by the service.
    await http()
      .post('/v1/auth/mfa/verify')
      .send({ mfaToken: 'not-a-jwt', recoveryCode: RECOVERY })
      .expect(400);
    const forged = await new JwtService().signAsync(
      { sub: 'mfa-1', typ: 'mfa' },
      { secret: 'f'.repeat(48) },
    );
    const res = await http()
      .post('/v1/auth/mfa/verify')
      .send({ mfaToken: forged, recoveryCode: RECOVERY })
      .expect(401);
    expect(res.body.message).toBe('MFA_CHALLENGE_EXPIRED');
  });

  it('writes security events to the audit log', async () => {
    await app.get(AuditWriter).flush();
    const events = prisma.auditLogs.filter((r) => r.resourceType === 'auth').map((r) => r.path);
    expect(events).toEqual(
      expect.arrayContaining([
        'LOGIN_FAILED',
        'LOGIN_SUCCESS',
        'MFA_CHALLENGE_ISSUED',
        'MFA_RECOVERY_FAILED',
        'MFA_RECOVERY_CODE_USED',
      ]),
    );
  });
});
