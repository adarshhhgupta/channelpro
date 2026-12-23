import { Pool, PoolClient, QueryConfig, QueryResult, QueryResultRow } from 'pg';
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
    // Opening a connection takes about six trips to the database, so spare ones are kept for a while.
    // Below the 350 seconds after which AWS silently forgets a quiet connection.
    idleTimeoutMillis: 240_000,
    connectionTimeoutMillis: 10_000,
    keepAlive: true,
    keepAliveInitialDelayMillis: 30_000,
  });

  pool.on('error', (err) => {
    logger.warn({ err }, 'idle database connection dropped');
  });

  return pool;
}

/** One statement. Given up on after 30 seconds, so a dead connection cannot hold its caller for ever. */
export async function query<T extends QueryResultRow = QueryResultRow>(
  text: string,
  params?: unknown[]
): Promise<QueryResult<T>> {
  return getPool().query<T>({ text, values: params, query_timeout: 30_000 } as QueryConfig);
}

/**
 * SET LOCAL limits apply to this transaction only, so they are safe behind a transaction pooler.
 * They stop one stuck query or lock from holding a pooled connection for ever. Sent together with
 * BEGIN: the database is far away, and every separate message costs a full trip.
 */
export async function withTransaction<T>(fn: (client: PoolClient) => Promise<T>, opts: { statementTimeoutMs?: number; lockTimeoutMs?: number } = {}): Promise<T> {
  const client = await getPool().connect();
  let broken: Error | undefined;
  try {
    await client.query(
      `BEGIN; SET LOCAL statement_timeout = ${Math.floor(opts.statementTimeoutMs ?? 20_000)}; SET LOCAL lock_timeout = ${Math.floor(opts.lockTimeoutMs ?? 10_000)}`
    );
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
