import { AuditWriter } from '../../src/common/audit-writer.service';
import {
  AuthAuditService,
  LOCK_MINUTES,
  MAX_FAILED_LOGINS,
} from '../../src/common/auth-audit.service';

function fakePrisma() {
  return {
    auditLog: { createMany: jest.fn().mockResolvedValue({ count: 0 }) },
    user: { update: jest.fn() },
  };
}

describe('AuditWriter', () => {
  afterEach(() => jest.useRealTimers());

  it('batches rows into a single insert after the flush interval', async () => {
    jest.useFakeTimers();
    const prisma = fakePrisma();
    const writer = new AuditWriter(prisma as never);
    writer.enqueue({ method: 'GET', path: '/a', statusCode: 200 });
    writer.enqueue({ method: 'GET', path: '/b', statusCode: 200 });
    expect(prisma.auditLog.createMany).not.toHaveBeenCalled();
    await jest.advanceTimersByTimeAsync(AuditWriter.FLUSH_MS);
    expect(prisma.auditLog.createMany).toHaveBeenCalledTimes(1);
    expect(prisma.auditLog.createMany.mock.calls[0][0].data).toHaveLength(2);
  });

  it('flushes immediately when the batch is full', async () => {
    const prisma = fakePrisma();
    const writer = new AuditWriter(prisma as never);
    for (let i = 0; i < AuditWriter.MAX_BATCH; i++)
      writer.enqueue({ method: 'GET', path: `/${i}`, statusCode: 200 });
    await writer.flush();
    expect(prisma.auditLog.createMany).toHaveBeenCalledTimes(1);
  });

  it('retries a failed batch once and flushes on shutdown', async () => {
    const prisma = fakePrisma();
    prisma.auditLog.createMany.mockRejectedValueOnce(new Error('blip'));
    const writer = new AuditWriter(prisma as never);
    writer.enqueue({ method: 'POST', path: '/x', statusCode: 201 });
    await writer.onApplicationShutdown();
    expect(prisma.auditLog.createMany).toHaveBeenCalledTimes(2);
  });
});

describe('AuthAuditService', () => {
  it('locks the account after too many failures', async () => {
    const prisma = fakePrisma();
    prisma.user.update.mockResolvedValueOnce({ failedLogins: MAX_FAILED_LOGINS });
    const writer = { enqueue: jest.fn() };
    const svc = new AuthAuditService(prisma as never, writer as never);
    const before = Date.now();
    await svc.recordFailure('u1', 'LOGIN_FAILED', { ip: '1.2.3.4' });
    const lock = prisma.user.update.mock.calls[1][0].data;
    expect(lock.failedLogins).toBe(0);
    expect(lock.lockedUntil.getTime()).toBeGreaterThanOrEqual(before + LOCK_MINUTES * 60_000);
    expect(writer.enqueue.mock.calls.map((c) => c[0].path)).toEqual([
      'LOGIN_FAILED',
      'LOGIN_LOCKED',
    ]);
    expect(writer.enqueue.mock.calls[0][0].statusCode).toBe(401);
  });

  it('only counts below the threshold', async () => {
    const prisma = fakePrisma();
    prisma.user.update.mockResolvedValueOnce({ failedLogins: 1 });
    const svc = new AuthAuditService(prisma as never, { enqueue: jest.fn() } as never);
    await svc.recordFailure('u1', 'LOGIN_FAILED');
    expect(prisma.user.update).toHaveBeenCalledTimes(1);
  });
});
