import { Pool, PoolClient, QueryResult, QueryResultRow } from 'pg';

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
  });

  pool.on('error', (err) => {
    console.error('[pg] Unexpected idle client error:', err.message);
  });

  return pool;
}

export async function query<T extends QueryResultRow = QueryResultRow>(
  text: string,
  params?: unknown[]
): Promise<QueryResult<T>> {
  return getPool().query<T>(text, params);
}

export async function withTransaction<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await getPool().connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    try {
      await client.query('ROLLBACK');
    } catch (rollbackErr) {
      console.error('[pg] Rollback error:', rollbackErr);
    }
    throw err;
  } finally {
    client.release();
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
