/**
 * Copies every row from one MNIS PostgreSQL database to another (e.g. moving Neon from the US
 * to Frankfurt). The source is only READ; nothing in it is changed or deleted.
 *
 *   node scripts/copy-database.js --from "<old DIRECT_URL>" --to "<new DIRECT_URL>"
 *
 * Steps: (1) create the schema on the target with the project's migrations, (2) refuse to
 * continue if the target already holds data, (3) copy tables parent-first in batches,
 * (4) compare the row count of every table. Use the DIRECT (non "-pooler") URLs.
 *
 * All reads happen inside one REPEATABLE READ transaction, i.e. a frozen snapshot of the
 * source taken when the copy starts: the copy is consistent even if the old system is still
 * receiving traffic. Anything written to the old database after that moment is NOT copied,
 * so stop using the system (or switch it to the new database) right after the copy.
 */
const { execSync } = require('child_process');
const path = require('path');
const { PrismaClient } = require('@prisma/client');

const BATCH = 500;

function arg(name) {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : undefined;
}

const hostOf = (url) => {
  try {
    return new URL(url).host;
  } catch {
    return '(invalid URL)';
  }
};

async function main() {
  const from = arg('from');
  const to = arg('to');
  if (!from || !to) {
    console.error('Usage: node scripts/copy-database.js --from "<old url>" --to "<new url>"');
    process.exit(2);
  }
  if (hostOf(from) === hostOf(to)) throw new Error('Source and target are the same database.');
  console.log(`Source: ${hostOf(from)}\nTarget: ${hostOf(to)}`);

  console.log('\n[1/4] Creating the schema on the target (prisma migrate deploy)...');
  execSync('npx prisma migrate deploy', {
    cwd: path.join(__dirname, '..'),
    stdio: 'inherit',
    env: { ...process.env, DATABASE_URL: to, DIRECT_URL: to },
  });

  const srcClient = new PrismaClient({ datasources: { db: { url: from } } });
  const dst = new PrismaClient({ datasources: { db: { url: to } } });
  try {
    await srcClient.$transaction((src) => copyAll(src, dst), {
      isolationLevel: 'RepeatableRead',
      maxWait: 60_000,
      timeout: 60 * 60_000,
    });
  } finally {
    await srcClient.$disconnect();
    await dst.$disconnect();
  }
}

async function copyAll(src, dst) {
  const [{ at }] = await src.$queryRawUnsafe(`SELECT now()::text AS at`);
  console.log(`Snapshot of the source taken at ${at}`);
  {
    const tables = (
      await src.$queryRawUnsafe(
        `SELECT tablename AS name FROM pg_tables
         WHERE schemaname = 'public' AND tablename <> '_prisma_migrations' ORDER BY tablename`,
      )
    ).map((r) => r.name);

    // Parent tables must be copied before the tables that reference them.
    const fks = await src.$queryRawUnsafe(
      `SELECT c.conrelid::regclass::text AS child, c.confrelid::regclass::text AS parent
       FROM pg_constraint c JOIN pg_namespace n ON n.oid = c.connamespace
       WHERE c.contype = 'f' AND n.nspname = 'public'`,
    );
    const clean = (t) => t.replace(/^public\./, '').replace(/"/g, '');
    const deps = new Map(tables.map((t) => [t, new Set()]));
    for (const { child, parent } of fks) {
      const c = clean(child);
      const p = clean(parent);
      if (c !== p && deps.has(c)) deps.get(c).add(p);
    }
    const order = [];
    const pending = new Set(tables);
    while (pending.size) {
      const ready = [...pending].filter((t) => [...deps.get(t)].every((p) => !pending.has(p)));
      if (!ready.length)
        throw new Error(`Circular foreign keys between: ${[...pending].join(', ')}`);
      for (const t of ready) {
        order.push(t);
        pending.delete(t);
      }
    }

    console.log('\n[2/4] Checking the target is empty...');
    for (const t of order) {
      const [{ n }] = await dst.$queryRawUnsafe(`SELECT count(*)::int AS n FROM "${t}"`);
      if (n > 0) {
        throw new Error(
          `Target table "${t}" already has ${n} rows. Copy only into a fresh, empty database.`,
        );
      }
    }

    console.log(`\n[3/4] Copying ${order.length} tables...`);
    for (const t of order) {
      const selfRefs = fks.filter((f) => clean(f.child) === t && clean(f.parent) === t).length;
      let copied = 0;
      for (let offset = 0; ; offset += BATCH) {
        const rows = await src.$queryRawUnsafe(
          `SELECT coalesce(json_agg(x), '[]'::json)::text AS data FROM
             (SELECT * FROM "${t}" ORDER BY ctid LIMIT ${BATCH} OFFSET ${offset}) x`,
        );
        const data = rows[0].data;
        if (data === '[]') break;
        // json_populate_recordset keeps every column's exact type (enums, arrays, jsonb, timestamps).
        const n = await dst.$executeRawUnsafe(
          `INSERT INTO "${t}" SELECT * FROM json_populate_recordset(null::"${t}", $1::json)`,
          data,
        );
        copied += n;
      }
      console.log(`  ${t.padEnd(28)} ${copied}${selfRefs ? '  (self-referencing)' : ''}`);
    }

    console.log('\n[4/4] Verifying row counts...');
    let ok = true;
    for (const t of order) {
      const [{ n: a }] = await src.$queryRawUnsafe(`SELECT count(*)::int AS n FROM "${t}"`);
      const [{ n: b }] = await dst.$queryRawUnsafe(`SELECT count(*)::int AS n FROM "${t}"`);
      if (a !== b) {
        ok = false;
        console.error(`  MISMATCH ${t}: source ${a}, target ${b}`);
      }
    }
    if (!ok) throw new Error('Row counts differ: do not switch to the new database yet.');
    console.log('  All tables match. The new database is ready.');
    console.log(`  (Contains everything up to ${at}; switch the system over now.)`);
  }
}

main().catch((e) => {
  console.error(`\nCopy failed: ${e.message}`);
  process.exit(1);
});
