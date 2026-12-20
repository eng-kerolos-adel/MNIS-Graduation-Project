import { randomBytes } from 'crypto';

// Throwaway keys generated per run: tests never use real secrets or a real database.
process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = 'postgresql://test:test@127.0.0.1:1/mnis_test';
process.env.JWT_ACCESS_SECRET = randomBytes(32).toString('hex');
process.env.RX_SIGNING_KEY = randomBytes(32).toString('hex');
process.env.BLIND_INDEX_KEY = randomBytes(32).toString('hex');
process.env.ENCRYPTION_KEY = randomBytes(32).toString('base64');
process.env.SWAGGER_ENABLED = 'false';
delete process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
delete process.env.GOOGLE_APPLICATION_CREDENTIALS;
delete process.env.K_SERVICE;
delete process.env.FUNCTION_TARGET;
delete process.env.AI_SERVICE_URL;
delete process.env.AI_SERVICE_KEY;
