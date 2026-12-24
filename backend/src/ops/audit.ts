import { sha256 } from '../lib/secretbox';
import type { Account, WsChange, WsData } from '../engines/workspace.engine';

export interface AuditEntry {
  tenantId: string;
  seq: number;
  at: string;
  actorId: string;
  actorName: string;
  actorRole: string;
  action: string;
  detail: Record<string, unknown>;
  prevHash: string;
  hash: string;
}
export type AuditInput = Pick<AuditEntry, 'at' | 'actorId' | 'actorName' | 'actorRole' | 'action' | 'detail'>;

export const GENESIS = '0'.repeat(64);

/** JSON with sorted keys: jsonb does not keep key order, and the hash must survive a round trip. */
export function canonical(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map((x) => canonical(x ?? null)).join(',')}]`;
  if (v && typeof v === 'object') {
    return `{${Object.entries(v as Record<string, unknown>)
      .filter(([, x]) => x !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([k, x]) => `${JSON.stringify(k)}:${canonical(x)}`)
      .join(',')}}`;
  }
  return JSON.stringify(v ?? null);
}

export function chain(tenantId: string, prev: { seq: number; hash: string } | null, e: AuditInput): AuditEntry {
  const seq = (prev?.seq ?? 0) + 1;
  const prevHash = prev?.hash ?? GENESIS;
  return { ...e, tenantId, seq, prevHash, hash: sha256(prevHash + canonical({ tenantId, seq, ...e })) };
}

/** Recomputes the chain. Returns the first entry that does not fit, or null when all is intact. */
export function firstBroken(entries: AuditEntry[], start: { seq: number; hash: string } | null = null): number | null {
  let prev = start;
  for (const e of entries) {
    const { at, actorId, actorName, actorRole, action, detail } = e;
    const want: AuditEntry = chain(e.tenantId, prev, { at, actorId, actorName, actorRole, action, detail });
    if (want.seq !== e.seq || want.prevHash !== e.prevHash || want.hash !== e.hash) return e.seq;
    prev = e;
  }
  return null;
}

const NOISE = new Set(['notifications', 'activity', 'stockMoves']);
const scalar = (v: unknown) => v === null || ['string', 'number', 'boolean'].includes(typeof v);

/** What a command changed, field by field, e.g. products/prd_1: sellingPrice 14000 -> 15000. */
export function describeChanges(before: WsData, changes: WsChange[]): Record<string, unknown>[] {
  const out: Record<string, unknown>[] = [];
  for (const c of changes) {
    if (out.length >= 25) break;
    if (c.op === 'tenant') out.push({ what: 'company', fields: diff(before.tenant, c.rec) });
    else if (c.op === 'account') {
      const old = before.accounts.find((a) => a.id === c.rec.id);
      const fields = diff(old, c.rec);
      for (const secret of ['secretHash', 'recoveryHash']) if (secret in fields) fields[secret] = 'changed';
      out.push({ what: `accounts/${c.rec.id}`, fields });
    } else if (NOISE.has(c.col)) continue;
    else if (c.op === 'del') out.push({ what: `${c.col}/${c.id}`, deleted: true });
    else out.push({ what: `${c.col}/${c.rec.id}`, fields: diff((before[c.col] as { id: string }[]).find((x) => x.id === c.rec.id), c.rec) });
  }
  return out;
}

function diff(before: object | undefined, after: object): Record<string, unknown> {
  const b = (before || {}) as Record<string, unknown>;
  const fields: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(after)) {
    if (k === 'id' || !scalar(v) || b[k] === v || (!before && (v === null || v === ''))) continue;
    const cut = (x: unknown) => (typeof x === 'string' ? x.slice(0, 120) : x ?? null);
    fields[k] = before ? [cut(b[k]), cut(v)] : cut(v);
  }
  return fields;
}

export const auditOf = (actor: Account, at: string, action: string, detail: Record<string, unknown>): AuditInput => ({
  at,
  actorId: actor.id,
  actorName: actor.name.slice(0, 120),
  actorRole: actor.staffCategory || actor.role,
  action,
  detail,
});
