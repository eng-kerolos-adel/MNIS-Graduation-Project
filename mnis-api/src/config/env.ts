import 'dotenv/config';
import { z } from 'zod';

const emptyToUndefined = (v: unknown) => (v === '' ? undefined : v);

const schema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.coerce.number().default(3001),
  DATABASE_URL: z.string().min(1),
  JWT_ACCESS_SECRET: z.string().min(32),
  JWT_REFRESH_SECRET: z.string().min(32).optional(),
  RX_SIGNING_KEY: z.string().min(32),
  BLIND_INDEX_KEY: z.string().min(32),
  ENCRYPTION_KEY: z.string().min(40),
  ACCESS_TTL_SECONDS: z.coerce.number().default(900),
  REFRESH_TTL_DAYS: z.coerce.number().default(7),
  CORS_ORIGINS: z.string().default('http://localhost:3000'),
  SWAGGER_ENABLED: z.string().default('false'),
  // Number of reverse proxies in front of the API (Render = 1; Render behind Vercel rewrites = 2)
  TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(5).default(1),
  // Optional Firebase integration (Admin SDK / Local Emulators / FCM HTTP v1 / Firestore real-time)
  MNIS_FIREBASE_PROJECT_ID: z.string().optional(),
  FIREBASE_PROJECT_ID: z.string().optional(),
  FIREBASE_SERVICE_ACCOUNT_JSON: z.string().optional(),
  FIREBASE_AUTH_EMULATOR_HOST: z.string().optional(),
  FIRESTORE_EMULATOR_HOST: z.string().optional(),
  // Share of a dispensed prescription the national insurance (UHIA) pays for an insured patient.
  INSURANCE_COVERAGE_PCT: z.coerce.number().min(0).max(100).default(80),
  // Ministry AI service (mnis-ai, Python). Unset URL = AI features answer 503 AI_SERVICE_UNAVAILABLE.
  AI_SERVICE_URL: z.preprocess(emptyToUndefined, z.string().url().optional()),
  AI_SERVICE_KEY: z.preprocess(emptyToUndefined, z.string().min(24).optional()),
  AI_TIMEOUT_MS: z.coerce.number().int().min(1000).max(300000).default(55000),
  // Patient SMS (referral/prescription updates). 'off' = log only; set a provider + its keys to send.
  SMS_PROVIDER: z.enum(['off', 'twilio']).default('off'),
  TWILIO_ACCOUNT_SID: z.string().optional(),
  TWILIO_AUTH_TOKEN: z.string().optional(),
  TWILIO_FROM: z.string().optional(),
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  // Fail fast at boot with the names of the bad variables (never the values).
  const bad = parsed.error.issues.map((i) => i.path.join('.')).join(', ');
  throw new Error(`Invalid or missing environment variables: ${bad}`);
}

export const env = parsed.data;
export const isProd =
  env.NODE_ENV === 'production' || Boolean(process.env.K_SERVICE || process.env.FUNCTION_TARGET);
