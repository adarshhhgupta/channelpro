import type { PoolClient } from 'pg';
import { hasDatabaseUrl, query, withTransaction } from '../lib/pg';
import { AuditEntry, AuditInput, chain } from './audit';

type Runner = Pick<PoolClient, 'query'>;

export interface OutboxInput {
  /** Unique within the workspace: enqueuing the same id twice is a no-op. */
  id: string;
  topic: string;
  payload: Record<string, unknown>;
}
export interface OutboxJob extends OutboxInput {
  tenantId: string;
  attempts: number;
}
export type Provider = 'razorpay' | 'whatsapp';
export interface IntegrationRow {
  tenantId: string;
  provider: Provider;
  public: Record<string, unknown>;
  sealed: string;
  updatedAt: string;
}
export interface IdemHit {
  action: string;
  result: unknown;
}

/** How long a claimed job may run before another worker may take it over. */
const LEASE_SECONDS = 90;

/* ---- Pieces that run inside a workspace transaction (Postgres) ---- */

export const pgTx = {
  async appendAudit(c: Runner, tenantId: string, e: AuditInput): Promise<void> {
    // The caller holds the tenant lock, so the chain has one writer.
    const last = await c.query<{ seq: string; hash: string }>(`SELECT seq, hash FROM ws_audit WHERE tenant_id = $1 ORDER BY seq DESC LIMIT 1`, [tenantId]);
    const n = chain(tenantId, last.rows[0] ? { seq: Number(last.rows[0].seq), hash: last.rows[0].hash } : null, e);
    await c.query(
      `INSERT INTO ws_audit (tenant_id, seq, at, actor_id, actor_name, actor_role, action, detail, prev_hash, hash) VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9,$10)`,
      [n.tenantId, n.seq, n.at, n.actorId, n.actorName, n.actorRole, n.action, JSON.stringify(n.detail), n.prevHash, n.hash]
    );
  },
  async enqueue(c: Runner, tenantId: string, jobs: OutboxInput[]): Promise<void> {
    for (const j of jobs) {
      await c.query(`INSERT INTO ws_outbox (id, tenant_id, topic, payload) VALUES ($1,$2,$3,$4::jsonb) ON CONFLICT (id) DO NOTHING`, [`${tenantId}:${j.id}`, tenantId, j.topic, JSON.stringify(j.payload)]);
    }
  },
  async getIdem(c: Runner, tenantId: string, accountId: string, key: string): Promise<IdemHit | null> {
    const r = await c.query<IdemHit>(`SELECT action, result FROM ws_idempotency WHERE tenant_id = $1 AND account_id = $2 AND key = $3`, [tenantId, accountId, key]);
    return r.rows[0] || null;
  },
  async putIdem(c: Runner, tenantId: string, accountId: string, key: string, action: string, result: unknown): Promise<void> {
    await c.query(`INSERT INTO ws_idempotency (tenant_id, account_id, key, action, result) VALUES ($1,$2,$3,$4,$5::jsonb)`, [tenantId, accountId, key, action, JSON.stringify(result ?? null)]);
  },
};

export interface OpsStore {
  listAudit(tenantId: string, opts: { before?: number; limit: number; ascending?: boolean; after?: number }): Promise<AuditEntry[]>;
  claim(limit: number): Promise<OutboxJob[]>;
  finish(id: string): Promise<void>;
  postpone(id: string, delayMs: number, error: string, dead: boolean): Promise<void>;
  outboxStats(): Promise<Record<string, number>>;
  /** True when this event still needs processing. */
  receive(provider: string, tenantId: string, eventId: string): Promise<boolean>;
  processed(provider: string, tenantId: string, eventId: string): Promise<void>;
  getIntegration(tenantId: string, provider: Provider): Promise<IntegrationRow | null>;
  saveIntegration(row: Omit<IntegrationRow, 'updatedAt'>): Promise<void>;
  deleteIntegration(tenantId: string, provider: Provider): Promise<void>;
  tenantsWith(provider: Provider): Promise<string[]>;
  cleanup(): Promise<void>;
}

/* -------------------------------- Memory -------------------------------- */

export class MemoryOpsStore implements OpsStore {
  audit = new Map<string, AuditEntry[]>();
  jobs = new Map<string, OutboxJob & { status: string; dueAt: number; error?: string }>();
  inbox = new Map<string, boolean>();
  idem = new Map<string, IdemHit>();
  integrations = new Map<string, IntegrationRow>();

  appendAudit(tenantId: string, e: AuditInput) {
    const list = this.audit.get(tenantId) || [];
    list.push(chain(tenantId, list[list.length - 1] || null, e));
    this.audit.set(tenantId, list);
  }
  enqueue(tenantId: string, jobs: OutboxInput[]) {
    for (const j of jobs) {
      const id = `${tenantId}:${j.id}`;
      if (!this.jobs.has(id)) this.jobs.set(id, { ...j, id, tenantId, attempts: 0, status: 'pending', dueAt: Date.now() });
    }
  }
  async listAudit(tenantId: string, o: { before?: number; limit: number; ascending?: boolean; after?: number }) {
    const l = (this.audit.get(tenantId) || []).filter((e) => (o.before === undefined || e.seq < o.before) && (o.after === undefined || e.seq > o.after));
    return (o.ascending ? l : [...l].reverse()).slice(0, o.limit);
  }
  async claim(limit: number) {
    const now = Date.now();
    const due = [...this.jobs.values()].filter((j) => (j.status === 'pending' || j.status === 'working') && j.dueAt <= now).slice(0, limit);
    for (const j of due) Object.assign(j, { status: 'working', attempts: j.attempts + 1, dueAt: now + LEASE_SECONDS * 1000 });
    return due.map((j) => ({ ...j }));
  }
  async finish(id: string) {
    const j = this.jobs.get(id);
    if (j) j.status = 'done';
  }
  async postpone(id: string, delayMs: number, error: string, dead: boolean) {
    const j = this.jobs.get(id);
    if (j) Object.assign(j, { status: dead ? 'dead' : 'pending', dueAt: Date.now() + delayMs, error });
  }
  async outboxStats() {
    const out: Record<string, number> = {};
    for (const j of this.jobs.values()) out[j.status] = (out[j.status] || 0) + 1;
    return out;
  }
  async receive(p: string, t: string, e: string) {
    const k = `${p}|${t}|${e}`;
    if (this.inbox.get(k)) return false;
    this.inbox.set(k, false);
    return true;
  }
  async processed(p: string, t: string, e: string) {
    this.inbox.set(`${p}|${t}|${e}`, true);
  }
  async getIntegration(t: string, p: Provider) {
    return this.integrations.get(`${t}|${p}`) || null;
  }
  async saveIntegration(row: Omit<IntegrationRow, 'updatedAt'>) {
    this.integrations.set(`${row.tenantId}|${row.provider}`, { ...row, updatedAt: new Date().toISOString() });
  }
  async deleteIntegration(t: string, p: Provider) {
    this.integrations.delete(`${t}|${p}`);
  }
  async tenantsWith(p: Provider) {
    return [...this.integrations.values()].filter((r) => r.provider === p).map((r) => r.tenantId);
  }
  async cleanup() {
    if (this.idem.size > 5000) this.idem.clear();
  }
}

/* ------------------------------- Postgres ------------------------------- */

const toAudit = (r: Record<string, any>): AuditEntry => ({
  tenantId: r.tenant_id, seq: Number(r.seq), at: r.at, actorId: r.actor_id, actorName: r.actor_name, actorRole: r.actor_role, action: r.action, detail: r.detail, prevHash: r.prev_hash, hash: r.hash,
});

export class PgOpsStore implements OpsStore {
  async listAudit(tenantId: string, o: { before?: number; limit: number; ascending?: boolean; after?: number }) {
    const r = await query(
      `SELECT * FROM ws_audit WHERE tenant_id = $1 AND ($2::bigint IS NULL OR seq < $2) AND ($3::bigint IS NULL OR seq > $3) ORDER BY seq ${o.ascending ? 'ASC' : 'DESC'} LIMIT $4`,
      [tenantId, o.before ?? null, o.after ?? null, o.limit]
    );
    return r.rows.map(toAudit);
  }
  async claim(limit: number) {
    // SKIP LOCKED lets several instances share the queue without waiting on, or repeating, each other.
    const r = await query<{ id: string; tenant_id: string; topic: string; payload: Record<string, unknown>; attempts: number }>(
      `UPDATE ws_outbox SET status = 'working', attempts = attempts + 1, due_at = CURRENT_TIMESTAMP + make_interval(secs => ${LEASE_SECONDS})
       WHERE id IN (SELECT id FROM ws_outbox WHERE status IN ('pending', 'working') AND due_at <= CURRENT_TIMESTAMP ORDER BY due_at LIMIT $1 FOR UPDATE SKIP LOCKED)
       RETURNING id, tenant_id, topic, payload, attempts`,
      [limit]
    );
    return r.rows.map((x) => ({ id: x.id, tenantId: x.tenant_id, topic: x.topic, payload: x.payload, attempts: x.attempts }));
  }
  async finish(id: string) {
    await query(`UPDATE ws_outbox SET status = 'done', last_error = NULL WHERE id = $1`, [id]);
  }
  async postpone(id: string, delayMs: number, error: string, dead: boolean) {
    await query(`UPDATE ws_outbox SET status = $2, due_at = CURRENT_TIMESTAMP + make_interval(secs => $3), last_error = $4 WHERE id = $1`, [id, dead ? 'dead' : 'pending', delayMs / 1000, error.slice(0, 500)]);
  }
  async outboxStats() {
    const r = await query<{ status: string; n: string }>(`SELECT status, count(*) AS n FROM ws_outbox GROUP BY status`);
    return Object.fromEntries(r.rows.map((x) => [x.status, Number(x.n)]));
  }
  async receive(provider: string, tenantId: string, eventId: string) {
    const r = await query<{ processed_at: Date | null }>(
      `INSERT INTO ws_inbox (provider, tenant_id, event_id) VALUES ($1,$2,$3)
       ON CONFLICT (provider, tenant_id, event_id) DO UPDATE SET received_at = ws_inbox.received_at RETURNING processed_at`,
      [provider, tenantId, eventId]
    );
    return r.rows[0].processed_at === null;
  }
  async processed(provider: string, tenantId: string, eventId: string) {
    await query(`UPDATE ws_inbox SET processed_at = CURRENT_TIMESTAMP WHERE provider = $1 AND tenant_id = $2 AND event_id = $3`, [provider, tenantId, eventId]);
  }
  async getIntegration(tenantId: string, provider: Provider) {
    const r = await query(`SELECT * FROM ws_integrations WHERE tenant_id = $1 AND provider = $2`, [tenantId, provider]);
    const x = r.rows[0] as Record<string, any> | undefined;
    return x ? { tenantId: x.tenant_id, provider: x.provider, public: x.public, sealed: x.sealed, updatedAt: new Date(x.updated_at).toISOString() } : null;
  }
  async saveIntegration(row: Omit<IntegrationRow, 'updatedAt'>) {
    await query(
      `INSERT INTO ws_integrations (tenant_id, provider, public, sealed) VALUES ($1,$2,$3::jsonb,$4)
       ON CONFLICT (tenant_id, provider) DO UPDATE SET public = EXCLUDED.public, sealed = EXCLUDED.sealed, updated_at = CURRENT_TIMESTAMP`,
      [row.tenantId, row.provider, JSON.stringify(row.public), row.sealed]
    );
  }
  async deleteIntegration(tenantId: string, provider: Provider) {
    await query(`DELETE FROM ws_integrations WHERE tenant_id = $1 AND provider = $2`, [tenantId, provider]);
  }
  async tenantsWith(provider: Provider) {
    const r = await query<{ tenant_id: string }>(`SELECT tenant_id FROM ws_integrations WHERE provider = $1`, [provider]);
    return r.rows.map((x) => x.tenant_id);
  }
  async cleanup() {
    await withTransaction(async (c) => {
      await c.query(`DELETE FROM ws_idempotency WHERE created_at < CURRENT_TIMESTAMP - INTERVAL '3 days'`);
      await c.query(`DELETE FROM ws_inbox WHERE processed_at < CURRENT_TIMESTAMP - INTERVAL '60 days'`);
      await c.query(`DELETE FROM ws_outbox WHERE status = 'done' AND created_at < CURRENT_TIMESTAMP - INTERVAL '14 days'`);
    });
  }
}

export const memoryOps = new MemoryOpsStore();
export const activeOps: OpsStore = hasDatabaseUrl() ? new PgOpsStore() : memoryOps;
