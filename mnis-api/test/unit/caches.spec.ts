import { Role } from '@prisma/client';
import { AuthStateCache } from '../../src/common/auth-state-cache';
import { TtlCache } from '../../src/common/ttl-cache';

describe('TtlCache', () => {
  afterEach(() => jest.useRealTimers());

  it('computes once for concurrent callers and caches until expiry', async () => {
    jest.useFakeTimers({ now: 0 });
    const cache = new TtlCache();
    const compute = jest.fn().mockResolvedValue(42);
    const [a, b] = await Promise.all([
      cache.wrap('k', 1000, compute),
      cache.wrap('k', 1000, compute),
    ]);
    expect([a, b]).toEqual([42, 42]);
    expect(compute).toHaveBeenCalledTimes(1);
    await cache.wrap('k', 1000, compute);
    expect(compute).toHaveBeenCalledTimes(1);
    jest.setSystemTime(1001);
    await cache.wrap('k', 1000, compute);
    expect(compute).toHaveBeenCalledTimes(2);
  });

  it('does not cache failures', async () => {
    const cache = new TtlCache();
    await expect(cache.wrap('k', 1000, () => Promise.reject(new Error('db')))).rejects.toThrow(
      'db',
    );
    await expect(cache.wrap('k', 1000, async () => 1)).resolves.toBe(1);
  });

  it('invalidates by prefix', async () => {
    const cache = new TtlCache();
    await cache.wrap('gis:1', 10_000, async () => 'old');
    cache.invalidate('gis:');
    await expect(cache.wrap('gis:1', 10_000, async () => 'new')).resolves.toBe('new');
  });
});

describe('AuthStateCache', () => {
  const user = {
    id: 'u1',
    role: Role.DOCTOR,
    patientId: null,
    mustChangePassword: false,
    phoneVerified: true,
  };
  afterEach(() => jest.useRealTimers());

  it('caches cleared users for TTL only', () => {
    jest.useFakeTimers({ now: 0 });
    const cache = new AuthStateCache();
    cache.set(user);
    expect(cache.get('u1')).toEqual(user);
    jest.setSystemTime(AuthStateCache.TTL_MS + 1);
    expect(cache.get('u1')).toBeUndefined();
  });

  it('never caches users with a pending security step', () => {
    const cache = new AuthStateCache();
    cache.set({ ...user, mustChangePassword: true });
    cache.set({ ...user, id: 'u2', phoneVerified: false });
    expect(cache.get('u1')).toBeUndefined();
    expect(cache.get('u2')).toBeUndefined();
  });

  it('invalidate and clear remove entries immediately', () => {
    const cache = new AuthStateCache();
    cache.set(user);
    cache.set({ ...user, id: 'u2' });
    cache.invalidate('u1');
    expect(cache.get('u1')).toBeUndefined();
    cache.clear();
    expect(cache.get('u2')).toBeUndefined();
  });
});
