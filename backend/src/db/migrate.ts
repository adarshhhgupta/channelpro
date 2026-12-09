import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import { closePool, hasDatabaseUrl, withTransaction } from '../lib/pg';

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
    path.resolve(__dirname, '../../../database/migrations'),
    path.resolve(process.cwd(), 'database/migrations'),
    path.resolve(process.cwd(), '../database/migrations'),
  ];
  for (const dir of candidates) {
    if (fs.existsSync(dir)) return dir;
  }
  throw new Error('Could not locate database/migrations directory');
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
    console.log('[migrate] No migration files found in', migrationsDir);
    return;
  }

  await withTransaction(async (client) => {
    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        filename VARCHAR(255) PRIMARY KEY,
        applied_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
      );
    `);

    const appliedRes = await client.query<{ filename: string }>(
      'SELECT filename FROM schema_migrations'
    );
    const applied = new Set(appliedRes.rows.map((r) => r.filename));

    for (const file of files) {
      if (applied.has(file)) {
        console.log(`[migrate] skip ${file} (already applied)`);
        continue;
      }

      const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf8');
      console.log(`[migrate] apply ${file}...`);
      await client.query(sql);
      await client.query('INSERT INTO schema_migrations (filename) VALUES ($1)', [file]);
      console.log(`[migrate] applied ${file}`);
    }
  });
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
