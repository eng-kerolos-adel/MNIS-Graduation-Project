/* Runs at build time on the host: applies Prisma migrations.
 *
 * Databases created before migrations existed (schema pushed with `prisma db push`) are
 * baselined automatically: when `migrate deploy` reports P3005 (schema not empty, no
 * migration history), the `0_init` migration — which is exactly that pushed schema — is
 * marked as applied and the remaining migrations are deployed on top of it. */
const { spawnSync } = require('child_process');
const fs = require('fs');

const BASELINE = '0_init';
const shell = process.platform === 'win32';

function npx(args, { capture = false } = {}) {
  const r = spawnSync('npx', args, {
    shell,
    encoding: 'utf8',
    stdio: capture ? ['inherit', 'pipe', 'pipe'] : 'inherit',
  });
  if (capture) {
    if (r.stdout) process.stdout.write(r.stdout);
    if (r.stderr) process.stderr.write(r.stderr);
  }
  return r;
}

function mustSucceed(r) {
  if (r.status !== 0) process.exit(r.status || 1);
}

const hasMigrations =
  fs.existsSync('prisma/migrations') &&
  fs.readdirSync('prisma/migrations').some((d) => fs.existsSync(`prisma/migrations/${d}/migration.sql`));

if (hasMigrations) {
  console.log('> prisma migrate deploy');
  const first = npx(['prisma', 'migrate', 'deploy'], { capture: true });
  if (first.status !== 0) {
    const out = `${first.stdout || ''}${first.stderr || ''}`;
    if (!out.includes('P3005')) process.exit(first.status || 1);
    console.log(`> existing schema without migration history: baselining ${BASELINE}`);
    mustSucceed(npx(['prisma', 'migrate', 'resolve', '--applied', BASELINE]));
    mustSucceed(npx(['prisma', 'migrate', 'deploy']));
  }
} else {
  console.warn('> No prisma/migrations folder: using `db push` (OK for the first demo deploy only).');
  mustSucceed(npx(['prisma', 'db', 'push', '--skip-generate']));
}

if (process.env.SEED_ON_DEPLOY === 'true') {
  console.log('> seeding demo data');
  const r = spawnSync('node', ['prisma/seed.js'], { stdio: 'inherit' });
  if (r.status !== 0) process.exit(r.status || 1);
}
