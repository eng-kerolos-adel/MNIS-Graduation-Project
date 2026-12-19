/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Minimal in-memory stand-in for PrismaService, enough to drive the real HTTP pipeline
 * (guards, validation, auth, 2FA, audit) end to end without a database. Models the e2e tests
 * do not care about answer with empty results.
 */
export interface FakeUser {
  id: string;
  email: string;
  role: string;
  passwordHash: string;
  isActive: boolean;
  mustChangePassword: boolean;
  failedLogins: number;
  lockedUntil: Date | null;
  mfaEnabled: boolean;
  mfaEnabledAt: Date | null;
  mfaPhone: string | null;
  mfaRecoveryCodes: string[];
  patientId: string | null;
  patient: { phoneVerifiedAt: Date | null } | null;
  [k: string]: unknown;
}

export function createFakePrisma() {
  const users: FakeUser[] = [];
  const refreshTokens: any[] = [];
  const auditLogs: any[] = [];

  const match = (u: FakeUser, where: any = {}) =>
    Object.entries(where).every(([k, v]) => {
      if (k === 'patient') return false; // national-ID lookups are not modelled
      if (v && typeof v === 'object' && 'has' in (v as any))
        return (u as any)[k]?.includes((v as any).has);
      if (v && typeof v === 'object' && 'not' in (v as any))
        return (u as any)[k] !== (v as any).not;
      return (u as any)[k] === v;
    });
  const apply = (u: FakeUser, data: any) => {
    for (const [k, v] of Object.entries(data)) {
      (u as any)[k] =
        v && typeof v === 'object' && 'increment' in (v as any)
          ? ((u as any)[k] ?? 0) + (v as any).increment
          : v;
    }
    return u;
  };
  const empty = () =>
    new Proxy(
      {},
      {
        get: (_t, op: string) => async () =>
          op.startsWith('findMany') || op === 'groupBy'
            ? []
            : op.startsWith('count')
              ? 0
              : op.endsWith('Many')
                ? { count: 0 }
                : null,
      },
    );

  const user = {
    findUnique: async ({ where }: any) => users.find((u) => match(u, where)) ?? null,
    findFirst: async ({ where }: any) => users.find((u) => match(u, where)) ?? null,
    findMany: async () => users,
    update: async ({ where, data }: any) => {
      const u = users.find((x) => match(x, where));
      if (!u) throw new Error('P2025');
      return apply(u, data);
    },
    updateMany: async ({ where, data }: any) => {
      const hit = users.filter((x) => match(x, where));
      hit.forEach((u) => apply(u, data));
      return { count: hit.length };
    },
  };
  const refreshToken = {
    create: async ({ data }: any) => {
      const row = { id: `rt${refreshTokens.length + 1}`, revokedAt: null, ...data };
      refreshTokens.push(row);
      return row;
    },
    findUnique: async ({ where }: any) => {
      const row = refreshTokens.find((r) => r.tokenHash === where.tokenHash);
      return row ? { ...row, user: users.find((u) => u.id === row.userId) } : null;
    },
    findFirst: async () => null,
    findMany: async () => [],
    update: async ({ where, data }: any) =>
      Object.assign(
        refreshTokens.find((r) => r.id === where.id),
        data,
      ),
    updateMany: async () => ({ count: 0 }),
  };
  const auditLog = {
    createMany: async ({ data }: any) => {
      auditLogs.push(...data);
      return { count: data.length };
    },
    findMany: async () => auditLogs,
  };

  const known: Record<string, unknown> = {
    user,
    refreshToken,
    auditLog,
    users,
    refreshTokens,
    auditLogs,
    $connect: async () => undefined,
    $disconnect: async () => undefined,
    $queryRaw: async () => [{ '?column?': 1 }],
    $transaction: async (ops: any) =>
      typeof ops === 'function' ? ops(prismaProxy) : Promise.all(ops),
    onModuleInit: async () => undefined,
    onModuleDestroy: async () => undefined,
  };
  const prismaProxy: any = new Proxy(known, {
    get: (t, k: string) =>
      k in t
        ? t[k]
        : typeof k === 'string' && !k.startsWith('$') && k !== 'then'
          ? empty()
          : undefined,
  });
  return prismaProxy as typeof known & {
    users: FakeUser[];
    auditLogs: any[];
    refreshTokens: any[];
  };
}

export function fakeUser(overrides: Partial<FakeUser>): FakeUser {
  return {
    id: 'u',
    email: 'u@mnis.test',
    role: 'DOCTOR',
    passwordHash: '',
    isActive: true,
    mustChangePassword: false,
    failedLogins: 0,
    lockedUntil: null,
    mfaEnabled: false,
    mfaEnabledAt: null,
    mfaPhone: null,
    mfaRecoveryCodes: [],
    patientId: null,
    patient: null,
    fullNameEn: 'Test User',
    fullNameAr: 'مستخدم',
    ...overrides,
  };
}
