import type { PoolClient } from 'pg';
import {
  Account,
  applyWsChanges,
  Collection,
  COLLECTIONS,
  StaffCategory,
  Tenant,
  WsChange,
  WsData,
  WsRole,
} from '../engines/workspace.engine';
import { hasDatabaseUrl, query, withTransaction } from '../lib/pg';
import { ConflictError, NotFoundError } from './errors';

/** Storage for workspaces. Every method is scoped to one tenant except the login lookups. */
export interface WsStore {
  readonly mode: 'memory' | 'postgres';
  createWorkspace(data: WsData): Promise<void>;
  findOwnerByEmail(email: string): Promise<Account | null>;
  findTenantByCode(code: string): Promise<Tenant | null>;
  findAccountByPhone(tenantId: string, phone: string): Promise<Account | null>;
  getAccount(id: string): Promise<Account | null>;
  load(tenantId: string): Promise<WsData>;
  /** Load under a per-tenant lock, compute changes, persist them atomically. */
  transact<T>(tenantId: string, fn: (data: WsData) => { changes: WsChange[]; value: T }): Promise<T>;
}

/* -------------------------------- Memory -------------------------------- */

export class MemoryWsStore implements WsStore {
  readonly mode = 'memory' as const;
  private tenants = new Map<string, WsData>();
  private locks = new Map<string, Promise<unknown>>();

  async createWorkspace(data: WsData): Promise<void> {
    const owner = data.accounts.find((a) => a.role === 'owner');
    if (owner?.email && (await this.findOwnerByEmail(owner.email))) throw new ConflictError('An account with this email already exists. Log in instead.');
    if ([...this.tenants.values()].some((t) => t.tenant.code === data.tenant.code)) throw new ConflictError('Workspace code clash, please retry');
    this.tenants.set(data.tenant.id, data);
  }

  async findOwnerByEmail(email: string): Promise<Account | null> {
    for (const t of this.tenants.values()) {
      const a = t.accounts.find((x) => x.role === 'owner' && x.email?.toLowerCase() === email.toLowerCase());
      if (a) return a;
    }
    return null;
  }

  async findTenantByCode(code: string): Promise<Tenant | null> {
    for (const t of this.tenants.values()) if (t.tenant.code === code.toUpperCase()) return t.tenant;
    return null;
  }

  async findAccountByPhone(tenantId: string, phone: string): Promise<Account | null> {
    return this.tenants.get(tenantId)?.accounts.find((a) => a.phone === phone && a.active) || null;
  }

  async getAccount(id: string): Promise<Account | null> {
    for (const t of this.tenants.values()) {
      const a = t.accounts.find((x) => x.id === id);
      if (a) return a;
    }
    return null;
  }

  async load(tenantId: string): Promise<WsData> {
    const d = this.tenants.get(tenantId);
    if (!d) throw new NotFoundError('Workspace not found');
    return d;
  }

  async transact<T>(tenantId: string, fn: (data: WsData) => { changes: WsChange[]; value: T }): Promise<T> {
    const prev = this.locks.get(tenantId) || Promise.resolve();
    const run = prev.then(async () => {
      const data = await this.load(tenantId);
      const { changes, value } = fn(data);
      this.tenants.set(tenantId, applyWsChanges(data, changes));
      return value;
    });
    this.locks.set(tenantId, run.catch(() => undefined));
    return run;
  }
}

/* ------------------------------- Postgres ------------------------------- */

type TenantRow = {
  id: string;
  code: string;
  company_name: string;
  owner_name: string;
  phone: string;
  city: string;
  state: string;
  gstin: string | null;
  plan: Tenant['plan'];
  status: Tenant['status'];
  trial_ends_at: string;
  is_demo: boolean;
  created_at: Date;
};
type AccountRow = {
  id: string;
  tenant_id: string;
  role: WsRole;
  name: string;
  email: string | null;
  phone: string | null;
  secret_hash: string;
  staff_category: StaffCategory | null;
  ref_id: string | null;
  active: boolean;
  created_at: Date;
};

const TENANT_COLS = `id, code, company_name, owner_name, phone, city, state, gstin, plan, status,
  to_char(trial_ends_at, 'YYYY-MM-DD') AS trial_ends_at, is_demo, created_at`;

const toTenant = (r: TenantRow): Tenant => ({
  id: r.id,
  code: r.code,
  companyName: r.company_name,
  ownerName: r.owner_name,
  phone: r.phone,
  city: r.city,
  state: r.state,
  gstin: r.gstin,
  plan: r.plan,
  status: r.status,
  trialEndsAt: r.trial_ends_at,
  isDemo: r.is_demo,
  createdAt: new Date(r.created_at).toISOString(),
});

const toAccount = (r: AccountRow): Account => ({
  id: r.id,
  tenantId: r.tenant_id,
  role: r.role,
  name: r.name,
  email: r.email,
  phone: r.phone,
  secretHash: r.secret_hash,
  staffCategory: r.staff_category,
  refId: r.ref_id,
  active: r.active,
  createdAt: new Date(r.created_at).toISOString(),
});

type Runner = Pick<PoolClient, 'query'>;

async function writeTenant(c: Runner, t: Tenant): Promise<void> {
  await c.query(
    `INSERT INTO ws_tenants (id, code, company_name, owner_name, phone, city, state, gstin, plan, status, trial_ends_at, is_demo, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
     ON CONFLICT (id) DO UPDATE SET company_name = EXCLUDED.company_name, owner_name = EXCLUDED.owner_name, phone = EXCLUDED.phone,
       city = EXCLUDED.city, state = EXCLUDED.state, gstin = EXCLUDED.gstin, plan = EXCLUDED.plan, status = EXCLUDED.status,
       trial_ends_at = EXCLUDED.trial_ends_at`,
    [t.id, t.code, t.companyName, t.ownerName, t.phone, t.city, t.state, t.gstin, t.plan, t.status, t.trialEndsAt, t.isDemo, t.createdAt]
  );
}

async function writeAccount(c: Runner, a: Account): Promise<void> {
  try {
    await c.query(
      `INSERT INTO ws_accounts (id, tenant_id, role, name, email, phone, secret_hash, staff_category, ref_id, active, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
       ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, phone = EXCLUDED.phone, secret_hash = EXCLUDED.secret_hash,
         staff_category = EXCLUDED.staff_category, active = EXCLUDED.active`,
      [a.id, a.tenantId, a.role, a.name, a.email, a.phone, a.secretHash, a.staffCategory, a.refId, a.active, a.createdAt]
    );
  } catch (err) {
    if ((err as { code?: string }).code === '23505') {
      throw new ConflictError(a.email ? 'An account with this email already exists. Log in instead.' : 'Someone in this workspace already uses that phone number');
    }
    throw err;
  }
}

async function writeRecord(c: Runner, tenantId: string, col: Collection, rec: { id: string }): Promise<void> {
  await c.query(
    `INSERT INTO ws_records (tenant_id, collection, id, data, updated_at) VALUES ($1, $2, $3, $4::jsonb, CURRENT_TIMESTAMP)
     ON CONFLICT (tenant_id, collection, id) DO UPDATE SET data = EXCLUDED.data, updated_at = CURRENT_TIMESTAMP`,
    [tenantId, col, rec.id, JSON.stringify(rec)]
  );
}

async function loadWith(c: Runner, tenantId: string): Promise<WsData> {
  const t = await c.query<TenantRow>(`SELECT ${TENANT_COLS} FROM ws_tenants WHERE id = $1`, [tenantId]);
  if (t.rowCount === 0) throw new NotFoundError('Workspace not found');
  const accounts = await c.query<AccountRow>(`SELECT * FROM ws_accounts WHERE tenant_id = $1 ORDER BY created_at`, [tenantId]);
  const recs = await c.query<{ collection: Collection; data: { id: string } }>(
    `SELECT collection, data FROM ws_records WHERE tenant_id = $1 ORDER BY updated_at, id`,
    [tenantId]
  );
  const data = Object.fromEntries(COLLECTIONS.map((col) => [col, [] as unknown[]])) as unknown as WsData;
  for (const r of recs.rows) (data[r.collection] as unknown[] | undefined)?.push(r.data);
  data.tenant = toTenant(t.rows[0]);
  data.accounts = accounts.rows.map(toAccount);
  return data;
}

export class PgWsStore implements WsStore {
  readonly mode = 'postgres' as const;

  async createWorkspace(data: WsData): Promise<void> {
    await withTransaction(async (c) => {
      const clash = await c.query(`SELECT 1 FROM ws_tenants WHERE code = $1`, [data.tenant.code]);
      if (clash.rowCount) throw new ConflictError('Workspace code clash, please retry');
      await writeTenant(c, data.tenant);
      for (const a of data.accounts) await writeAccount(c, a);
      for (const col of COLLECTIONS) for (const rec of data[col] as { id: string }[]) await writeRecord(c, data.tenant.id, col, rec);
    });
  }

  async findOwnerByEmail(email: string): Promise<Account | null> {
    const r = await query<AccountRow>(`SELECT * FROM ws_accounts WHERE role = 'owner' AND lower(email) = lower($1) LIMIT 1`, [email]);
    return r.rows[0] ? toAccount(r.rows[0]) : null;
  }

  async findTenantByCode(code: string): Promise<Tenant | null> {
    const r = await query<TenantRow>(`SELECT ${TENANT_COLS} FROM ws_tenants WHERE code = upper($1)`, [code]);
    return r.rows[0] ? toTenant(r.rows[0]) : null;
  }

  async findAccountByPhone(tenantId: string, phone: string): Promise<Account | null> {
    const r = await query<AccountRow>(`SELECT * FROM ws_accounts WHERE tenant_id = $1 AND phone = $2 AND active LIMIT 1`, [tenantId, phone]);
    return r.rows[0] ? toAccount(r.rows[0]) : null;
  }

  async getAccount(id: string): Promise<Account | null> {
    const r = await query<AccountRow>(`SELECT * FROM ws_accounts WHERE id = $1`, [id]);
    return r.rows[0] ? toAccount(r.rows[0]) : null;
  }

  async load(tenantId: string): Promise<WsData> {
    return loadWith({ query: (text: string, params?: unknown[]) => query(text, params) } as unknown as Runner, tenantId);
  }

  async transact<T>(tenantId: string, fn: (data: WsData) => { changes: WsChange[]; value: T }): Promise<T> {
    return withTransaction(async (c) => {
      // One writer per workspace at a time keeps stock, numbering and balances consistent.
      await c.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, [`ws:${tenantId}`]);
      const data = await loadWith(c, tenantId);
      const { changes, value } = fn(data);
      for (const ch of changes) {
        if (ch.op === 'tenant') await writeTenant(c, ch.rec);
        else if (ch.op === 'account') await writeAccount(c, ch.rec);
        else if (ch.op === 'put') await writeRecord(c, tenantId, ch.col, ch.rec);
        else await c.query(`DELETE FROM ws_records WHERE tenant_id = $1 AND collection = $2 AND id = $3`, [tenantId, ch.col, ch.id]);
      }
      return value;
    });
  }
}

export const activeWsStore: WsStore = hasDatabaseUrl() ? new PgWsStore() : new MemoryWsStore();
