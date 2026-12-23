import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import { logger } from '../lib/logger';
import { closePool, hasDatabaseUrl, query, withTransaction } from '../lib/pg';

const LOCK_ID = 728_401_996;
const LONG = { statementTimeoutMs: 120_000, lockTimeoutMs: 60_000 };

function loadEnv(): void {
  const candidates = [
    path.resolve(process.cwd(), '.env'),
    path.resolve(__dirname, '../../.env'),
    path.resolve(__dirname, '../../../.env'),
  ];
  for (const envPath of candidates) {
    if (fs.existsSync(envPath)) {
      dotenv.config({ path: envPath });
    }
  }
}

function resolveMigrationsDir(): string {
  const candidates = [
    path.resolve(__dirname, '../../migrations'),
    path.resolve(process.cwd(), 'migrations'),
    path.resolve(process.cwd(), 'backend/migrations'),
  ];
  for (const dir of candidates) {
    if (fs.existsSync(dir)) return dir;
  }
  throw new Error('Could not locate backend/migrations directory');
}

export async function runMigrations(): Promise<void> {
  loadEnv();
  if (!hasDatabaseUrl()) {
    throw new Error('DATABASE_URL is required to run migrations');
  }

  const migrationsDir = resolveMigrationsDir();
  const files = fs
    .readdirSync(migrationsDir)
    .filter((f) => /^\d+_.+\.sql$/.test(f))
    .sort();

  if (files.length === 0) {
    return;
  }

  // Almost every start: nothing is new, which one trip can tell. Visitors wait while the server starts.
  const applied = await query<{ filename: string }>('SELECT filename FROM schema_migrations').catch((err) => {
    if (err.code === '42P01') return { rows: [] }; // the very first start: the table does not exist yet
    throw err;
  });
  const done = new Set(applied.rows.map((r) => r.filename));
  if (files.every((f) => done.has(f))) return;

  await withTransaction(async (client) => {
    await client.query(`SELECT pg_advisory_xact_lock(${LOCK_ID})`);
    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        filename VARCHAR(255) PRIMARY KEY,
        applied_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
      );
    `);
  }, LONG);

  // One transaction per file: a failing file changes nothing, and earlier files stay applied. The lock
  // makes two servers starting together take turns.
  for (const file of files) {
    await withTransaction(async (client) => {
      await client.query(`SELECT pg_advisory_xact_lock(${LOCK_ID})`);
      const done = await client.query('SELECT 1 FROM schema_migrations WHERE filename = $1', [file]);
      if (done.rowCount) return;
      logger.info({ file }, 'applying migration');
      await client.query(fs.readFileSync(path.join(migrationsDir, file), 'utf8'));
      await client.query('INSERT INTO schema_migrations (filename) VALUES ($1)', [file]);
    }, LONG);
  }
}

if (require.main === module) {
  runMigrations()
    .then(() => {
      console.log('[migrate] Done.');
      return closePool();
    })
    .catch(async (err) => {
      console.error('[migrate] Failed:', err);
      await closePool().catch(() => {});
      process.exit(1);
    });
}
