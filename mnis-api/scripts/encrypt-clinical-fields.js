/* One-off, idempotent migration: seals clinical free text and uploaded files that were stored
 * before field-level encryption existed. Already-sealed values (prefix `enc:`) are skipped, so it
 * is safe to run more than once. Usage: `npm run db:encrypt-existing` (add `-- --dry-run` to only count).
 * Uses the same AES-256-GCM format as src/common/crypto.service.ts. */
require('dotenv').config();
const { createCipheriv, randomBytes } = require('crypto');
const { PrismaClient } = require('@prisma/client');

const PREFIX = 'enc:';
const BATCH = 50;
const dryRun = process.argv.includes('--dry-run');

const key = Buffer.from(process.env.ENCRYPTION_KEY || '', 'base64');
if (key.length !== 32) {
  console.error('ENCRYPTION_KEY must be base64 for exactly 32 bytes');
  process.exit(1);
}

function seal(plain) {
  if (plain === null || plain === undefined || plain === '' || plain.startsWith(PREFIX)) return plain;
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const enc = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return PREFIX + ['v1', iv.toString('base64'), tag.toString('base64'), enc.toString('base64')].join(':');
}

const TARGETS = [
  { model: 'document', fields: ['fileBase64'] },
  { model: 'radiologyUpload', fields: ['fileBase64', 'notes'] },
  { model: 'orCase', fields: ['notes'] },
  { model: 'referral', fields: ['responseNoteEn', 'responseNoteAr'] },
];

(async () => {
  const prisma = new PrismaClient();
  try {
    for (const { model, fields } of TARGETS) {
      let cursor;
      let sealed = 0;
      for (;;) {
        const rows = await prisma[model].findMany({
          select: { id: true, ...Object.fromEntries(fields.map((f) => [f, true])) },
          orderBy: { id: 'asc' },
          take: BATCH,
          ...(cursor ? { skip: 1, cursor: { id: cursor } } : {}),
        });
        if (!rows.length) break;
        cursor = rows[rows.length - 1].id;
        for (const row of rows) {
          const data = {};
          for (const f of fields) {
            const v = row[f];
            if (typeof v === 'string' && v !== '' && !v.startsWith(PREFIX)) data[f] = seal(v);
          }
          if (!Object.keys(data).length) continue;
          sealed++;
          if (!dryRun) await prisma[model].update({ where: { id: row.id }, data });
        }
      }
      console.log(`${model}: ${sealed} row(s) ${dryRun ? 'to seal' : 'sealed'}`);
    }
  } finally {
    await prisma.$disconnect();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
