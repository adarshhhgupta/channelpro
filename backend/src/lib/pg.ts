import { Pool, PoolClient, QueryResult, QueryResultRow } from 'pg';
import { logger } from './logger';

let pool: Pool | null = null;

/**
 * Determine whether SSL should be enabled for the given Postgres connection string.
 * Supabase pooler connections require SSL (rejectUnauthorized: false is used for
 * the Supabase pooler certificate chain), whereas local Docker/localhost Postgres
 * typically runs without TLS.
 */
export function resolveSslConfig(databaseUrl: string): boolean | { rejectUnauthorized: false } {
  if (process.env.DB_SSL === 'false') return false;
  if (process.env.DB_SSL === 'true') return { rejectUnauthorized: false };

  try {
    const parsed = new URL(databaseUrl);
    const host = parsed.hostname.toLowerCase();
    const isLocalHost = host === 'localhost' || host === '127.0.0.1' || host === 'postgres';
    if (!isLocalHost || parsed.searchParams.get('sslmode') === 'require') {
      return { rejectUnauthorized: false };
    }
    return false;
  } catch {
    return { rejectUnauthorized: false };
  }
}

export function hasDatabaseUrl(): boolean {
  return Boolean(process.env.DATABASE_URL && process.env.DATABASE_URL.trim().length > 0);
}

/**
 * Returns the singleton pg Pool.
 *
 * NOTE: Supabase's transaction pooler (port 6543) does NOT support named
 * prepared statements. Always use plain parameterized queries
 * (`pool.query(sql, params)`) without a `name` field.
 */
export function getPool(): Pool {
  if (pool) return pool;

  const connectionString = process.env.DATABASE_URL?.trim();
  if (!connectionString) {
    throw new Error('DATABASE_URL is not configured');
  }

  pool = new Pool({
    connectionString,
    ssl: resolveSslConfig(connectionString),
    max: 5, // Keep pool small for Supabase free-tier / Render limits
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
    keepAlive: true,
  });

  pool.on('error', (err) => {
    logger.warn({ err }, 'idle database connection dropped');
  });

  return pool;
}

export async function query<T extends QueryResultRow = QueryResultRow>(
  text: string,
  params?: unknown[]
): Promise<QueryResult<T>> {
  return getPool().query<T>(text, params);
}

/**
 * SET LOCAL limits apply to this transaction only, so they are safe behind a transaction pooler.
 * They stop one stuck query or lock from holding a pooled connection for ever.
 */
export async function withTransaction<T>(fn: (client: PoolClient) => Promise<T>, opts: { statementTimeoutMs?: number; lockTimeoutMs?: number } = {}): Promise<T> {
  const client = await getPool().connect();
  let broken: Error | undefined;
  try {
    await client.query('BEGIN');
    await client.query(`SET LOCAL statement_timeout = ${Math.floor(opts.statementTimeoutMs ?? 20_000)}`);
    await client.query(`SET LOCAL lock_timeout = ${Math.floor(opts.lockTimeoutMs ?? 10_000)}`);
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    try {
      await client.query('ROLLBACK');
    } catch (rollbackErr) {
      // The connection itself is gone: drop it from the pool instead of handing it to the next request.
      broken = rollbackErr as Error;
      logger.warn({ err: rollbackErr }, 'rollback failed');
    }
    throw err;
  } finally {
    client.release(broken);
  }
}

export async function checkDbHealth(): Promise<void> {
  await query('SELECT 1');
}

export async function closePool(): Promise<void> {
  if (pool) {
    const current = pool;
    pool = null;
    await current.end();
  }
}
