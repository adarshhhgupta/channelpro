import { mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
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
import { isVisit } from '../engines/workspace.sample';
import { logger } from '../lib/logger';
import { hasDatabaseUrl, query } from '../lib/pg';
import { backoffMs, LruCache, sleep, TakeTurns } from '../lib/resilience';
import { AuditEntry, AuditInput, chain } from '../ops/audit';
import { activeOps, IdemHit, memoryOps, OpsStore, OutboxInput } from '../ops/ops.store';
import { AppError, ConflictError, NotFoundError } from './errors';

/** The random workspace code is in use; signing up again with another one will work. */
export class CodeTakenError extends ConflictError {
  constructor() {
    super('Could not reserve a workspace code. Please try again.');
  }
}

/** What a transaction writes. Everything here commits together or not at all. */
export interface TxOut<T> {
  changes: WsChange[];
  value: T;
  audit?: AuditInput;
  outbox?: OutboxInput[];
}
/** Remembers the result under a key the client chose, so a retry does not repeat the work. */
export interface IdemKey {
  accountId: string;
  key: string;
  action: string;
  /** False for results that must not be stored, such as a newly made PIN. */
  storeResult: boolean;
}
function replay<T>(hit: { action: string; result: unknown } | null, idem: IdemKey): { value: T } | null {
  if (!hit) return null;
  if (hit.action !== idem.action) throw new ConflictError('That request id was already used for something else');
  if (!idem.storeResult) throw new ConflictError('This was already done. Refresh to see it.');
  return { value: hit.result as T };
}

/** A workspace as it was at one moment. `version` goes up with every change to it. */
export interface Snapshot {
  /** Shared by everyone who reads this version, so it must never be changed in place. */
  data: WsData;
  version: number;
}

/** Storage for workspaces. Every method is scoped to one tenant except the login lookups. */
export interface WsStore {
  readonly mode: 'memory' | 'file' | 'postgres';
  createWorkspace(data: WsData): Promise<void>;
  findOwnerByEmail(email: string): Promise<Account | null>;
  findTenantByCode(code: string): Promise<Tenant | null>;
  findAccountByPhone(tenantId: string, phone: string): Promise<Account | null>;
  getAccount(id: string): Promise<Account | null>;
  read(tenantId: string): Promise<Snapshot>;
  load(tenantId: string): Promise<WsData>;
  /**
   * Computes changes from the current data and saves them, all or nothing. Changes to one workspace
   * happen one after another. `fn` may run again if somebody else saved first, so it must only compute.
   */
  transact<T>(tenantId: string, fn: (data: WsData) => TxOut<T>, idem?: IdemKey): Promise<Snapshot & { value: T }>;
}

/* -------------------------------- Memory -------------------------------- */

export class MemoryWsStore implements WsStore {
  readonly mode: 'memory' | 'file' = 'memory';
  private tenants = new Map<string, WsData>();
  private versions = new Map<string, number>();
  private turns = new TakeTurns();
  constructor(readonly ops = memoryOps) {}

  protected put(tenantId: string, data: WsData): void {
    this.tenants.set(tenantId, data);
    this.versions.set(tenantId, (this.versions.get(tenantId) ?? Date.now()) + 1);
  }
  /** Called when a change to a workspace is complete. */
  protected changed(_tenantId: string, _data: WsData): void {}

  async createWorkspace(data: WsData): Promise<void> {
    const owner = data.accounts.find((a) => a.role === 'owner');
    if (owner?.email && (await this.findOwnerByEmail(owner.email))) throw new ConflictError('An account with this email already exists. Log in instead.');
    if ([...this.tenants.values()].some((t) => t.tenant.code === data.tenant.code)) throw new CodeTakenError();
    this.put(data.tenant.id, data);
    this.changed(data.tenant.id, data);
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

  async read(tenantId: string): Promise<Snapshot> {
    const data = this.tenants.get(tenantId);
    if (!data) throw new NotFoundError('Workspace not found');
    return { data, version: this.versions.get(tenantId) as number };
  }

  async load(tenantId: string): Promise<WsData> {
    return (await this.read(tenantId)).data;
  }

  transact<T>(tenantId: string, fn: (data: WsData) => TxOut<T>, idem?: IdemKey): Promise<Snapshot & { value: T }> {
    return this.turns.run(tenantId, async () => {
      const idemId = idem && `${tenantId}|${idem.accountId}|${idem.key}`;
      const now = await this.read(tenantId);
      const seen = idem && replay<T>(this.ops.idem.get(idemId as string) || null, idem);
      if (seen) return { ...now, value: seen.value };
      const { changes, value, audit, outbox } = fn(now.data);
      this.put(tenantId, applyWsChanges(now.data, changes));
      if (audit) this.ops.appendAudit(tenantId, audit);
      if (outbox) this.ops.enqueue(tenantId, outbox);
      if (idem) this.ops.idem.set(idemId as string, { action: idem.action, result: idem.storeResult ? value : null });
      const after = await this.read(tenantId);
      this.changed(tenantId, after.data);
      return { ...after, value };
    });
  }
}

/* --------------------------------- Files -------------------------------- */

/**
 * For a computer without a database. One file per distributor, written before the answer goes out, so an
 * account made here is still here after the server was restarted. The published server uses Postgres.
 */
export class FileWsStore extends MemoryWsStore {
  override readonly mode = 'file' as const;
  /** How many distributors were found when it started. */
  readonly found: number;

  constructor(readonly folder: string, ops = memoryOps) {
    super(ops);
    mkdirSync(folder, { recursive: true });
    const files = readdirSync(folder).filter((f) => f.endsWith('.json'));
    this.found = files.filter((f) => this.open(join(folder, f))).length;
  }

  private open(file: string): boolean {
    try {
      const { data, audit } = JSON.parse(readFileSync(file, 'utf8')) as Kept;
      // A file written before a new kind of record existed does not have its list yet.
      const lists = Object.fromEntries(COLLECTIONS.map((col) => [col, data[col] ?? []]));
      this.put(data.tenant.id, { ...data, ...lists } as WsData);
      this.ops.audit.set(data.tenant.id, audit);
      return true;
    } catch (err) {
      logger.error({ err, file }, 'this account could not be read; its file was left as it is');
      return false;
    }
  }

  protected override changed(tenantId: string, data: WsData): void {
    const kept: Kept = { data, audit: this.ops.audit.get(tenantId) || [] };
    const [text, file] = [JSON.stringify(kept), join(this.folder, `${tenantId}.json`)];
    try {
      // Written beside the old file and swapped in, so a power cut leaves the old one or the new one, whole.
      writeFileSync(`${file}.new`, text, { mode: 0o600 });
      renameSync(`${file}.new`, file);
    } catch {
      writeFileSync(file, text, { mode: 0o600 }); // Windows will not replace a file another program has open
    }
  }
}
type Kept = { data: WsData; audit: AuditEntry[] };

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
  recovery_hash: string | null;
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
  recoveryHash: r.recovery_hash,
  staffCategory: r.staff_category,
  refId: r.ref_id,
  active: r.active,
  createdAt: new Date(r.created_at).toISOString(),
});

/**
 * The database can be a long way from the server (0.2 seconds a trip), so what counts is how often we
 * talk to it, not how much one statement does: a read is one trip, a save is a read and one more.
 */

/** Sends a workspace's contents only if its version is not the one we already hold ($2). */
const READ = `
  SELECT t.version,
    CASE WHEN t.version = $2::bigint THEN NULL ELSE json_build_object(
      'tenant', row_to_json(t),
      'accounts', (SELECT json_agg(a ORDER BY a.created_at, a.id) FROM ws_accounts a WHERE a.tenant_id = t.id),
      'records', (SELECT json_agg(json_build_array(r.collection, r.data) ORDER BY r.updated_at, r.id COLLATE "C") FROM ws_records r WHERE r.tenant_id = t.id),
      'tail', (SELECT json_build_object('seq', x.seq, 'hash', x.hash) FROM ws_audit x WHERE x.tenant_id = t.id ORDER BY x.seq DESC LIMIT 1)
    )::text END AS fresh,
    (SELECT json_build_object('action', i.action, 'result', i.result) FROM ws_idempotency i
      WHERE i.tenant_id = t.id AND i.account_id = $3 AND i.key = $4) AS seen
  FROM ws_tenants t WHERE t.id = $1`;

interface Copy extends Snapshot {
  /** The end of the audit trail, so the next entry can be chained without asking for it. */
  tail: { seq: number; hash: string } | null;
  /** Length of its JSON, to limit how much memory copies may use. */
  size: number;
  /** When all of it last came from the database. Saving keeps a copy current but does not renew this. */
  readAt: number;
}

function toWsData(tenant: TenantRow, accounts: AccountRow[], records: [Collection, { id: string }][]): WsData {
  const data = Object.fromEntries(COLLECTIONS.map((col) => [col, [] as unknown[]])) as unknown as WsData;
  for (const [col, rec] of records) (data[col] as unknown[] | undefined)?.push(rec);
  data.tenant = toTenant(tenant);
  data.accounts = accounts.map(toAccount);
  return data;
}

const accountRow = (a: Account) => ({
  id: a.id, role: a.role, name: a.name, email: a.email, phone: a.phone, secret_hash: a.secretHash, recovery_hash: a.recoveryHash ?? null, staff_category: a.staffCategory, ref_id: a.refId, active: a.active, created_at: a.createdAt,
});
/** `from` yields one row when the save may go ahead and none when it may not. */
const insertAccounts = (from: string, tenantId: string, rows: string) => `
  INSERT INTO ws_accounts (id, tenant_id, role, name, email, phone, secret_hash, recovery_hash, staff_category, ref_id, active, created_at)
  SELECT a.id, ${tenantId}::text, a.role, a.name, a.email, a.phone, a.secret_hash, a.recovery_hash, a.staff_category, a.ref_id, a.active, a.created_at
  FROM ${from}, jsonb_to_recordset(${rows}::jsonb) AS a(id text, role text, name text, email text, phone text, secret_hash text, recovery_hash text, staff_category text, ref_id text, active boolean, created_at timestamptz)
  ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, email = EXCLUDED.email, phone = EXCLUDED.phone, secret_hash = EXCLUDED.secret_hash,
    recovery_hash = EXCLUDED.recovery_hash, staff_category = EXCLUDED.staff_category, active = EXCLUDED.active`;

/** Adds a whole workspace's logins and records. updated_at keeps the original order. */
const insertAll = (from: string) => `
  accts AS (${insertAccounts(from, '$1', '$2')}),
  recs AS (
    INSERT INTO ws_records (tenant_id, collection, id, data, updated_at)
    SELECT $1::text, r.col, r.id, r.data, CURRENT_TIMESTAMP + r.n * INTERVAL '1 microsecond'
    FROM ${from}, unnest($3::text[], $4::text[], $5::jsonb[]) WITH ORDINALITY AS r(col, id, data, n)
  )`;
const allParams = (data: WsData) => {
  const recs = COLLECTIONS.flatMap((col) => (data[col] as { id: string }[]).map((rec) => ({ col, id: rec.id, json: JSON.stringify(rec) })));
  return [data.tenant.id, JSON.stringify(data.accounts.map(accountRow)), recs.map((r) => r.col), recs.map((r) => r.id), recs.map((r) => r.json)];
};

type Touched = { col: Collection; id: string; json: string | null };
/** What reading the workspace back would give: changed records move to the end, in order of id. */
function carry(data: WsData, touched: Touched[]): WsData {
  const next = { ...data } as Record<Collection, { id: string }[]> & WsData;
  for (const col of new Set(touched.map((t) => t.col))) {
    const mine = touched.filter((t) => t.col === col);
    const ids = new Set(mine.map((t) => t.id));
    const written = mine.filter((t) => t.json !== null).sort((a, b) => (a.id < b.id ? -1 : 1)).map((t) => JSON.parse(t.json as string));
    (next as Record<Collection, { id: string }[]>)[col] = [...(data[col] as { id: string }[]).filter((x) => !ids.has(x.id)), ...written];
  }
  return next;
}

/** Copies are shared, so under test they are frozen: code that edits one in place then fails loudly. */
function shared<T>(v: T): T {
  if (process.env.VITEST && v && typeof v === 'object' && !Object.isFrozen(v)) Object.values(Object.freeze(v)).forEach(shared);
  return v;
}

const violated = (err: unknown) => ((err as { code?: string }).code === '23505' ? (err as { constraint?: string }).constraint : undefined);
const MAX_WAITING = 60;
/** Read everything again after this long, so edits made by hand in the database show up. */
const REREAD_AFTER = 10 * 60_000;
const MAX_TRIES = 8;

export class PgWsStore implements WsStore {
  readonly mode = 'postgres' as const;
  /** 16 million characters of JSON is roughly 80 MB in memory. */
  private copies = new LruCache<Copy>(16_000_000, REREAD_AFTER);
  private turns = new TakeTurns();

  async createWorkspace(data: WsData): Promise<void> {
    const t = data.tenant;
    try {
      await query(
        `WITH t AS (
           INSERT INTO ws_tenants (id, code, company_name, owner_name, phone, city, state, gstin, plan, status, trial_ends_at, is_demo, created_at)
           VALUES ($1, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17) RETURNING id
         ), ${insertAll('t')} SELECT id FROM t`,
        [...allParams(data), t.code, t.companyName, t.ownerName, t.phone, t.city, t.state, t.gstin, t.plan, t.status, t.trialEndsAt, t.isDemo, t.createdAt]
      );
    } catch (err) {
      if (violated(err) === 'ws_tenants_code_key') throw new CodeTakenError();
      throw friendlier(err);
    }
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

  async read(tenantId: string): Promise<Snapshot> {
    const { data, version } = (await this.fetch(tenantId)).copy;
    return { data, version };
  }

  async load(tenantId: string): Promise<WsData> {
    return (await this.fetch(tenantId)).copy.data;
  }

  /** One trip: always asks the database for the version, and gets the contents only when it has moved. */
  private async fetch(tenantId: string, idem?: IdemKey): Promise<{ copy: Copy; seen: IdemHit | null }> {
    const copy = this.copies.get(tenantId);
    const held = copy && Date.now() - copy.readAt < REREAD_AFTER ? copy : undefined;
    const r = await query<{ version: string; fresh: string | null; seen: IdemHit | null }>(READ, [tenantId, held?.version ?? null, idem?.accountId ?? null, idem?.key ?? null]);
    const row = r.rows[0];
    if (!row) {
      this.copies.delete(tenantId);
      throw new NotFoundError('Workspace not found');
    }
    if (held && row.fresh === null) return { copy: held, seen: row.seen };
    const text = row.fresh as string;
    const f = JSON.parse(text) as { tenant: TenantRow; accounts: AccountRow[] | null; records: [Collection, { id: string }][] | null; tail: Copy['tail'] };
    return { copy: this.keep(tenantId, { version: Number(row.version), data: toWsData(f.tenant, f.accounts || [], f.records || []), tail: f.tail, size: text.length, readAt: Date.now() }), seen: row.seen };
  }

  private keep(tenantId: string, copy: Copy): Copy {
    shared(copy.data);
    // A slow read may finish after a newer version was saved; it must not replace it.
    if ((this.copies.get(tenantId)?.version ?? 0) <= copy.version) this.copies.set(tenantId, copy, copy.size);
    return copy;
  }

  async transact<T>(tenantId: string, fn: (data: WsData) => TxOut<T>, idem?: IdemKey): Promise<Snapshot & { value: T }> {
    if (this.turns.waiting(tenantId) >= MAX_WAITING) throw new AppError(503, 'Many people are saving at once. Please try again in a few seconds.');
    return this.turns.run(tenantId, async () => {
      for (let attempt = 0; attempt < MAX_TRIES; attempt++) {
        if (attempt) await sleep(backoffMs(attempt, 40, 800));
        const { copy, seen } = await this.fetch(tenantId, idem);
        const earlier = idem && replay<T>(seen, idem);
        if (earlier) return { data: copy.data, version: copy.version, value: earlier.value };
        const out = fn(copy.data);
        const saved = await this.save(tenantId, copy, out, idem);
        if (saved) return { ...saved, value: out.value };
      }
      throw new AppError(503, 'Others are saving at the same moment. Please try again.');
    });
  }

  /**
   * Writes everything in one statement, which the database does completely or not at all, and only if
   * the workspace is still at the version the changes were computed from. Returns null when it is not.
   */
  private async save<T>(tenantId: string, was: Copy, out: TxOut<T>, idem?: IdemKey): Promise<Snapshot | null> {
    let tenant: Tenant | null = null;
    const accounts = new Map<string, Account>();
    const touched = new Map<string, Touched>(); // the last word on each record
    for (const c of out.changes) {
      if (c.op === 'tenant') tenant = c.rec;
      else if (c.op === 'account') accounts.set(c.rec.id, c.rec);
      else if (c.op === 'put') touched.set(`${c.col}/${c.rec.id}`, { col: c.col, id: c.rec.id, json: JSON.stringify(c.rec) });
      else touched.set(`${c.col}/${c.id}`, { col: c.col, id: c.id, json: null });
    }
    const all = [...touched.values()];
    const puts = all.filter((t) => t.json !== null);
    const dels = all.filter((t) => t.json === null);
    if (!out.changes.length && !out.audit && !out.outbox?.length && !idem) return was;

    const params: unknown[] = [tenantId, was.version];
    const p = (v: unknown) => `$${params.push(v)}`;
    let fields = '';
    if (tenant) {
      const t = tenant as Tenant;
      fields = `, company_name = ${p(t.companyName)}, owner_name = ${p(t.ownerName)}, phone = ${p(t.phone)}, city = ${p(t.city)}, state = ${p(t.state)},
        gstin = ${p(t.gstin)}, plan = ${p(t.plan)}, status = ${p(t.status)}, trial_ends_at = ${p(t.trialEndsAt)}`;
    }
    const steps = [`v AS (UPDATE ws_tenants SET version = version + 1${fields} WHERE id = $1::text AND version = $2::bigint RETURNING version)`];
    if (accounts.size) steps.push(`accts AS (${insertAccounts('v', '$1', p(JSON.stringify([...accounts.values()].map(accountRow))))})`);
    if (puts.length) {
      steps.push(`puts AS (
        INSERT INTO ws_records (tenant_id, collection, id, data)
        SELECT $1::text, r.col, r.id, r.data FROM v, unnest(${p(puts.map((t) => t.col))}::text[], ${p(puts.map((t) => t.id))}::text[], ${p(puts.map((t) => t.json))}::jsonb[]) AS r(col, id, data)
        ON CONFLICT (tenant_id, collection, id) DO UPDATE SET data = EXCLUDED.data, updated_at = CURRENT_TIMESTAMP)`);
    }
    if (dels.length) {
      steps.push(`dels AS (
        DELETE FROM ws_records w USING v, unnest(${p(dels.map((t) => t.col))}::text[], ${p(dels.map((t) => t.id))}::text[]) AS d(col, id)
        WHERE w.tenant_id = $1::text AND w.collection = d.col AND w.id = d.id)`);
    }
    let tail = was.tail;
    if (out.audit) {
      const n = chain(tenantId, was.tail, out.audit);
      tail = { seq: n.seq, hash: n.hash };
      steps.push(`trail AS (
        INSERT INTO ws_audit (tenant_id, seq, at, actor_id, actor_name, actor_role, action, detail, prev_hash, hash)
        SELECT $1::text, ${p(n.seq)}::bigint, ${p(n.at)}, ${p(n.actorId)}, ${p(n.actorName)}, ${p(n.actorRole)}, ${p(n.action)}, ${p(JSON.stringify(n.detail))}::jsonb, ${p(n.prevHash)}, ${p(n.hash)} FROM v)`);
    }
    if (out.outbox?.length) {
      steps.push(`jobs AS (
        INSERT INTO ws_outbox (id, tenant_id, topic, payload)
        SELECT j.id, $1::text, j.topic, j.payload FROM v, jsonb_to_recordset(${p(JSON.stringify(out.outbox.map((j) => ({ id: `${tenantId}:${j.id}`, topic: j.topic, payload: j.payload }))))}::jsonb) AS j(id text, topic text, payload jsonb)
        ON CONFLICT (id) DO NOTHING)`);
    }
    if (idem) {
      steps.push(`once AS (
        INSERT INTO ws_idempotency (tenant_id, account_id, key, action, result)
        SELECT $1::text, ${p(idem.accountId)}, ${p(idem.key)}, ${p(idem.action)}, ${p(JSON.stringify((idem.storeResult ? out.value : null) ?? null))}::jsonb FROM v)`);
    }

    let version: number;
    try {
      const r = await query<{ version: string }>(`WITH ${steps.join(', ')} SELECT version FROM v`, params);
      if (!r.rows[0]) return null; // somebody saved first: read again and recompute
      version = Number(r.rows[0].version);
    } catch (err) {
      // Something was written without raising the version (by hand, say), so our copy is out of date.
      if (violated(err) === 'ws_audit_pkey' || violated(err) === 'ws_idempotency_pkey') {
        this.copies.delete(tenantId);
        return null;
      }
      throw friendlier(err);
    }

    if (tenant || accounts.size) {
      // The database decides what these look like afterwards, so read them back.
      this.copies.delete(tenantId);
      return this.read(tenantId);
    }
    const { data } = this.keep(tenantId, { version, data: carry(was.data, all), tail, readAt: was.readAt, size: was.size + puts.reduce((n, t) => n + (t.json as string).length, 0) });
    return { data, version };
  }
}

function friendlier(err: unknown): unknown {
  if (violated(err) === 'ws_accounts_email_uq') return new ConflictError('An account with this email already exists. Log in instead.');
  if (violated(err) === 'ws_accounts_phone_uq') return new ConflictError('Someone in this workspace already uses that phone number');
  return err;
}

/** Tests start empty. A published server without its database keeps nothing, and refuses sign-ups (workspace.service). */
const keepsFiles = !process.env.VITEST && process.env.NODE_ENV !== 'production';
export const activeWsStore: WsStore = hasDatabaseUrl() ? new PgWsStore() : keepsFiles ? new FileWsStore(join(__dirname, '../../.data/accounts')) : new MemoryWsStore();

/* ------------------------------ Live demos ------------------------------ */

/**
 * Sample companies of the live demo's latest visitors, about 1 MB each. They never touch the database, and
 * one that was dropped is made again from the visitor's own steps (services/demo.service.ts).
 */
export const demos = new LruCache<{ store: MemoryWsStore; played: number }>(40, 2 * 3_600_000);
const nobody = new MemoryWsStore();
const demoStore = (tenantId: string) => (isVisit(tenantId) ? demos.get(tenantId)?.store ?? nobody : null);

/** Where this workspace is kept. */
export const storeFor = (tenantId: string): WsStore => demoStore(tenantId) ?? activeWsStore;
export const opsFor = (tenantId: string): OpsStore => demoStore(tenantId)?.ops ?? activeOps;
export const loadWorkspace = (tenantId: string): Promise<WsData> => storeFor(tenantId).load(tenantId);
