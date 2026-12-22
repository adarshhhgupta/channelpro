import { Pool } from 'pg';
import { resolveSslConfig } from '../lib/pg';

export const MAX_ROWS = 200;
const TIMEOUT_MS = 5000;

let pool: Pool | null = null;

/** Feature is off unless a SEPARATE connection string for the restricted role is configured. */
export const textSqlConfigured = () => Boolean(process.env.TEXT_TO_SQL_DATABASE_URL?.trim());

function getReadonlyPool(): Pool {
  if (pool) return pool;
  const connectionString = process.env.TEXT_TO_SQL_DATABASE_URL?.trim();
  if (!connectionString) throw new Error('TEXT_TO_SQL_DATABASE_URL is not configured');
  // Deliberately NOT the main DATABASE_URL pool.
  pool = new Pool({ connectionString, ssl: resolveSslConfig(connectionString), max: 3, idleTimeoutMillis: 30_000, connectionTimeoutMillis: 8000 });
  // Without a listener, a dropped idle connection would be an uncaught 'error' event and end the process.
  pool.on('error', () => undefined);
  return pool;
}

export async function closeReadonlyPool(): Promise<void> {
  if (pool) await pool.end();
  pool = null;
}

export interface TenantQueryResult {
  columns: string[];
  rows: Record<string, unknown>[];
  truncated: boolean;
}

/**
 * Runs already-validated SQL as the restricted role, in a READ ONLY transaction that is always rolled
 * back. `tenantId` is written to the `app.tenant_id` setting by the server; the SQL can't change it
 * (set_config is not an allowed function and the role is read-only).
 * The SQL is sent through the extended protocol (a bound LIMIT parameter), which PostgreSQL refuses
 * for multi-statement text - a second protocol-level barrier behind the validator.
 */
export async function runTenantQuery(tenantId: string, validatedSql: string): Promise<TenantQueryResult> {
  const client = await getReadonlyPool().connect();
  try {
    await client.query('BEGIN READ ONLY');
    await client.query(`SET LOCAL statement_timeout = ${TIMEOUT_MS}`);
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantId]);
    // Newlines guard against a trailing line comment swallowing the closing parenthesis.
    const res = await client.query(`SELECT * FROM (\n${validatedSql}\n) AS q LIMIT $1`, [MAX_ROWS + 1]);
    const truncated = res.rows.length > MAX_ROWS;
    return { columns: res.fields.map((f) => f.name), rows: res.rows.slice(0, MAX_ROWS), truncated };
  } finally {
    try {
      await client.query('ROLLBACK');
    } catch {
      /* connection already broken */
    }
    client.release();
  }
}
