import type { PoolClient } from 'pg';
import {
  applyMutations,
  BooksMutation,
  BooksSettings,
  BooksState,
  CostCentreCategory,
  createSeedBooks,
  Voucher,
  VoucherType,
} from '../engines/accounts.engine';
import { hasDatabaseUrl, query, withTransaction } from '../lib/pg';

/** Persistence for the books. Everything the accounting engine owns goes through here. */
export interface BooksStore {
  readonly mode: 'memory' | 'postgres';
  load(): Promise<BooksState>;
  apply(mutations: BooksMutation[]): Promise<void>;
}

/** Date in India (books are kept in IST, whatever the server's time zone). */
export function istDate(at: Date | string | number = Date.now()): string {
  const ms = new Date(at).getTime();
  return new Date(ms + 330 * 60000).toISOString().slice(0, 10);
}

export class MemoryBooksStore implements BooksStore {
  readonly mode = 'memory' as const;
  private state: BooksState = createSeedBooks(istDate());

  async load(): Promise<BooksState> {
    return this.state;
  }

  async apply(mutations: BooksMutation[]): Promise<void> {
    this.state = applyMutations(this.state, mutations);
  }
}

const DEFAULT_SETTINGS: BooksSettings = createSeedBooks('2026-04-01').settings;

export class PgBooksStore implements BooksStore {
  readonly mode = 'postgres' as const;

  async load(): Promise<BooksState> {
    const [settings, parties, items, godowns, stock, centres, tags, vouchers, entries, allocations, audit] = await Promise.all([
      query<{ locked_until: string | null; company_name: string; company_gstin: string; company_state: string; default_credit_days: number }>(
        `SELECT to_char(locked_until, 'YYYY-MM-DD') AS locked_until, company_name, company_gstin, company_state, default_credit_days FROM books_settings WHERE id = 1`
      ),
      query<{ retailer_id: string; gstin: string | null; state: string | null; credit_days: number | null; block_on_overdue: boolean }>(
        `SELECT retailer_id, gstin, state, credit_days, block_on_overdue FROM party_profiles`
      ),
      query<{ sku: string; hsn: string | null; gst_rate: string | null; alt_unit: string | null; alt_conversion: number | null }>(
        `SELECT sku, hsn, gst_rate, alt_unit, alt_conversion FROM item_profiles`
      ),
      query<{ id: string; name: string; location: string }>(`SELECT id, name, location FROM godowns ORDER BY (id = 'gd_main') DESC, name`),
      query<{ godown_id: string; sku: string; qty: number }>(`SELECT godown_id, sku, qty FROM godown_stock`),
      query<{ id: string; name: string; category: CostCentreCategory }>(`SELECT id, name, category FROM cost_centres ORDER BY category, name`),
      query<{ order_id: string; cost_centre_id: string }>(`SELECT order_id, cost_centre_id FROM order_cost_centres`),
      query<{
        id: string;
        number: string;
        type: VoucherType;
        date: string;
        party_ledger: string | null;
        amount: string;
        narration: string;
        cost_centre_id: string | null;
        status: 'active' | 'cancelled';
        created_by: string;
        created_at: Date;
        cancelled_at: Date | null;
        cancel_reason: string | null;
        on_account: string;
        items: Voucher['items'];
        meta: Voucher['meta'];
      }>(
        `SELECT id, number, type, to_char(date, 'YYYY-MM-DD') AS date, party_ledger, amount, narration, cost_centre_id,
                status, created_by, created_at, cancelled_at, cancel_reason, on_account, items, meta
         FROM vouchers ORDER BY date, created_at, number`
      ),
      query<{ voucher_id: string; ledger: string; debit: string; credit: string }>(
        `SELECT voucher_id, ledger, debit, credit FROM voucher_entries ORDER BY voucher_id, line_no`
      ),
      query<{ voucher_id: string; invoice_id: string; amount: string }>(
        `SELECT voucher_id, invoice_id, amount FROM bill_allocations ORDER BY voucher_id, invoice_id`
      ),
      query<{ id: string; at: Date; actor: string; action: string; entity_type: string; entity_id: string; summary: string }>(
        `SELECT id, at, actor, action, entity_type, entity_id, summary FROM books_audit_log ORDER BY at ASC, id ASC`
      ),
    ]);

    const s = settings.rows[0];
    const entriesBy = new Map<string, Voucher['entries']>();
    for (const e of entries.rows) {
      const list = entriesBy.get(e.voucher_id) || [];
      list.push({ ledger: e.ledger, debit: Number(e.debit), credit: Number(e.credit) });
      entriesBy.set(e.voucher_id, list);
    }
    const allocBy = new Map<string, Voucher['allocations']>();
    for (const a of allocations.rows) {
      const list = allocBy.get(a.voucher_id) || [];
      list.push({ invoiceId: a.invoice_id, amount: Number(a.amount) });
      allocBy.set(a.voucher_id, list);
    }

    return {
      settings: s
        ? {
            lockedUntil: s.locked_until,
            companyName: s.company_name,
            companyGstin: s.company_gstin,
            companyState: s.company_state,
            defaultCreditDays: Number(s.default_credit_days),
          }
        : { ...DEFAULT_SETTINGS },
      parties: parties.rows.map((p) => ({
        retailerId: p.retailer_id,
        gstin: p.gstin,
        state: p.state,
        creditDays: p.credit_days === null ? null : Number(p.credit_days),
        blockOnOverdue: p.block_on_overdue,
      })),
      items: items.rows.map((i) => ({
        sku: i.sku,
        hsn: i.hsn,
        gstRate: i.gst_rate === null ? null : Number(i.gst_rate),
        altUnit: i.alt_unit,
        altConversion: i.alt_conversion === null ? null : Number(i.alt_conversion),
      })),
      godowns: godowns.rows,
      godownStock: stock.rows.map((g) => ({ godownId: g.godown_id, sku: g.sku, qty: Number(g.qty) })),
      costCentres: centres.rows,
      orderCostCentres: tags.rows.map((t) => ({ orderId: t.order_id, costCentreId: t.cost_centre_id })),
      vouchers: vouchers.rows.map((v) => ({
        id: v.id,
        number: v.number,
        type: v.type,
        date: v.date,
        partyLedger: v.party_ledger,
        amount: Number(v.amount),
        narration: v.narration,
        costCentreId: v.cost_centre_id,
        status: v.status,
        derived: false,
        createdBy: v.created_by,
        createdAt: new Date(v.created_at).toISOString(),
        cancelledAt: v.cancelled_at ? new Date(v.cancelled_at).toISOString() : null,
        cancelReason: v.cancel_reason,
        entries: entriesBy.get(v.id) || [],
        allocations: allocBy.get(v.id) || [],
        onAccount: Number(v.on_account),
        items: v.items || [],
        meta: v.meta || {},
      })),
      audit: audit.rows.map((a) => ({
        id: a.id,
        at: new Date(a.at).toISOString(),
        actor: a.actor,
        action: a.action,
        entityType: a.entity_type,
        entityId: a.entity_id,
        summary: a.summary,
      })),
    };
  }

  async apply(mutations: BooksMutation[]): Promise<void> {
    if (mutations.length === 0) return;
    await withTransaction(async (client) => {
      for (const m of mutations) await this.applyOne(client, m);
    });
  }

  private async writeAllocations(client: PoolClient, voucherId: string, allocations: Voucher['allocations']): Promise<void> {
    await client.query(`DELETE FROM bill_allocations WHERE voucher_id = $1`, [voucherId]);
    for (const a of allocations) {
      await client.query(`INSERT INTO bill_allocations (voucher_id, invoice_id, amount) VALUES ($1, $2, $3)`, [voucherId, a.invoiceId, a.amount]);
    }
  }

  private async applyOne(client: PoolClient, m: BooksMutation): Promise<void> {
    switch (m.kind) {
      case 'voucher.create': {
        const v = m.voucher;
        await client.query(
          `INSERT INTO vouchers (id, number, type, date, party_ledger, amount, narration, cost_centre_id, status,
                                 created_by, created_at, on_account, items, meta)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13::jsonb, $14::jsonb)`,
          [
            v.id,
            v.number,
            v.type,
            v.date,
            v.partyLedger,
            v.amount,
            v.narration,
            v.costCentreId,
            v.status,
            v.createdBy,
            v.createdAt,
            v.onAccount,
            JSON.stringify(v.items),
            JSON.stringify(v.meta),
          ]
        );
        for (let i = 0; i < v.entries.length; i++) {
          const e = v.entries[i];
          await client.query(
            `INSERT INTO voucher_entries (voucher_id, line_no, ledger, debit, credit) VALUES ($1, $2, $3, $4, $5)`,
            [v.id, i + 1, e.ledger, e.debit, e.credit]
          );
        }
        await this.writeAllocations(client, v.id, v.allocations);
        return;
      }
      case 'voucher.cancel':
        await client.query(
          `UPDATE vouchers SET status = 'cancelled', cancelled_at = $2, cancel_reason = $3 WHERE id = $1 AND status = 'active'`,
          [m.voucherId, m.at, m.reason]
        );
        return;
      case 'voucher.allocations':
        await client.query(`UPDATE vouchers SET on_account = $2 WHERE id = $1`, [m.voucherId, m.onAccount]);
        await this.writeAllocations(client, m.voucherId, m.allocations);
        return;
      case 'audit':
        await client.query(
          `INSERT INTO books_audit_log (id, at, actor, action, entity_type, entity_id, summary) VALUES ($1, $2, $3, $4, $5, $6, $7)`,
          [m.entry.id, m.entry.at, m.entry.actor, m.entry.action, m.entry.entityType, m.entry.entityId, m.entry.summary]
        );
        return;
      case 'settings':
        await client.query(
          `INSERT INTO books_settings (id, locked_until, company_name, company_gstin, company_state, default_credit_days)
           VALUES (1, $1, $2, $3, $4, $5)
           ON CONFLICT (id) DO UPDATE SET locked_until = EXCLUDED.locked_until, company_name = EXCLUDED.company_name,
             company_gstin = EXCLUDED.company_gstin, company_state = EXCLUDED.company_state,
             default_credit_days = EXCLUDED.default_credit_days`,
          [m.settings.lockedUntil, m.settings.companyName, m.settings.companyGstin, m.settings.companyState, m.settings.defaultCreditDays]
        );
        return;
      case 'party.upsert':
        await client.query(
          `INSERT INTO party_profiles (retailer_id, gstin, state, credit_days, block_on_overdue) VALUES ($1, $2, $3, $4, $5)
           ON CONFLICT (retailer_id) DO UPDATE SET gstin = EXCLUDED.gstin, state = EXCLUDED.state,
             credit_days = EXCLUDED.credit_days, block_on_overdue = EXCLUDED.block_on_overdue`,
          [m.profile.retailerId, m.profile.gstin, m.profile.state, m.profile.creditDays, m.profile.blockOnOverdue]
        );
        return;
      case 'item.upsert':
        await client.query(
          `INSERT INTO item_profiles (sku, hsn, gst_rate, alt_unit, alt_conversion) VALUES ($1, $2, $3, $4, $5)
           ON CONFLICT (sku) DO UPDATE SET hsn = EXCLUDED.hsn, gst_rate = EXCLUDED.gst_rate,
             alt_unit = EXCLUDED.alt_unit, alt_conversion = EXCLUDED.alt_conversion`,
          [m.profile.sku, m.profile.hsn, m.profile.gstRate, m.profile.altUnit, m.profile.altConversion]
        );
        return;
      case 'godown.upsert':
        await client.query(
          `INSERT INTO godowns (id, name, location) VALUES ($1, $2, $3)
           ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, location = EXCLUDED.location`,
          [m.godown.id, m.godown.name, m.godown.location]
        );
        return;
      case 'godownStock.set':
        if (m.line.qty === 0) {
          await client.query(`DELETE FROM godown_stock WHERE godown_id = $1 AND sku = $2`, [m.line.godownId, m.line.sku]);
        } else {
          await client.query(
            `INSERT INTO godown_stock (godown_id, sku, qty) VALUES ($1, $2, $3)
             ON CONFLICT (godown_id, sku) DO UPDATE SET qty = EXCLUDED.qty`,
            [m.line.godownId, m.line.sku, m.line.qty]
          );
        }
        return;
      case 'costCentre.upsert':
        await client.query(
          `INSERT INTO cost_centres (id, name, category) VALUES ($1, $2, $3)
           ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, category = EXCLUDED.category`,
          [m.costCentre.id, m.costCentre.name, m.costCentre.category]
        );
        return;
      case 'orderCostCentre.set':
        await client.query(
          `DELETE FROM order_cost_centres
           WHERE order_id = $1 AND cost_centre_id IN (SELECT id FROM cost_centres WHERE category = $2)`,
          [m.orderId, m.category]
        );
        if (m.costCentreId) {
          await client.query(`INSERT INTO order_cost_centres (order_id, cost_centre_id) VALUES ($1, $2)`, [m.orderId, m.costCentreId]);
        }
        return;
    }
  }
}

export function createBooksStore(): BooksStore {
  return hasDatabaseUrl() ? new PgBooksStore() : new MemoryBooksStore();
}

export const activeBooksStore: BooksStore = createBooksStore();
