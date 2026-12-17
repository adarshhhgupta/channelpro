import { randomUUID } from 'node:crypto';
import {
  BooksCommandName,
  BooksEffect,
  BooksError,
  BooksReportName,
  BooksSource,
  CommandResult,
  creditCheck,
  CreditCheck,
  runCommand,
  runReport,
  toBaseQty,
} from '../engines/accounts.engine';
import { toPaise } from '../lib/money';
import { activeBooksStore, BooksStore, istDate } from '../repositories/books.store';
import { AppError, ConflictError, ForbiddenError, NotFoundError, ValidationError } from '../repositories/errors';
import { activeStore, ChannelProStore } from '../repositories/store';

/** Map engine errors to HTTP errors. */
export function toAppError(err: unknown): unknown {
  if (!(err instanceof BooksError)) return err;
  switch (err.code) {
    case 'not_found':
      return new NotFoundError(err.message);
    case 'conflict':
      return new ConflictError(err.message);
    case 'locked':
      return new AppError(423, err.message);
    case 'forbidden':
      return new ForbiddenError(err.message);
    default:
      return new ValidationError(err.message);
  }
}

/** Read the operational data and convert it to the engine's paise-based shape. */
export async function loadSource(store: ChannelProStore = activeStore): Promise<BooksSource> {
  const raw = await store.getAccountingSource();
  return {
    today: istDate(),
    retailers: raw.retailers.map((r) => ({ ...r, creditLimit: toPaise(r.creditLimit) })),
    products: raw.products.map((p) => ({ ...p, unitPrice: toPaise(p.unitPrice), costPrice: toPaise(p.costPrice) })),
    manufacturers: raw.manufacturers,
    orders: raw.orders.map((o) => ({
      id: o.id,
      retailerId: o.retailerId,
      date: istDate(o.createdAt),
      status: o.status,
      total: toPaise(o.totalAmount),
      items: o.items.map((i) => ({ sku: i.sku, qty: i.qty, unitPrice: toPaise(i.unitPrice) })),
    })),
    invoices: raw.invoices.map((i) => ({
      id: i.id,
      orderId: i.orderId,
      retailerId: i.retailerId,
      amount: toPaise(i.amount),
      status: i.status,
      date: istDate(i.createdAt),
      dueDate: i.dueDate,
    })),
    goodsReceipts: raw.goodsReceipts.map((g) => ({
      id: g.id,
      poId: g.poId,
      sku: g.sku,
      manufacturerId: g.manufacturerId,
      qty: g.receivedQty,
      status: g.status,
      date: istDate(g.receivedDate),
    })),
  };
}

/**
 * Commands run one at a time so voucher numbers and balances are computed from
 * a consistent snapshot (Render runs a single instance; the unique voucher
 * number index is the backstop).
 */
let queue: Promise<unknown> = Promise.resolve();
function serialize<T>(fn: () => Promise<T>): Promise<T> {
  const run = queue.then(fn, fn);
  queue = run.catch(() => undefined);
  return run;
}

async function applyEffect(store: ChannelProStore, effect: BooksEffect): Promise<void> {
  switch (effect.kind) {
    case 'invoice.paid':
      try {
        await store.payInvoice(effect.invoiceId);
      } catch (err) {
        if (!(err instanceof ConflictError)) throw err; // already paid is fine
      }
      return;
    case 'stock.adjust':
      await store.adjustStock(effect);
      return;
    case 'products.upsert':
      await store.upsertProducts(
        effect.products.map((p) => ({ ...p, unitPrice: p.unitPrice / 100, costPrice: p.costPrice / 100 }))
      );
      return;
    case 'retailers.upsert':
      await store.upsertRetailers(effect.retailers.map((r) => ({ ...r, creditLimit: r.creditLimit / 100 })));
      return;
  }
}

export interface BooksDeps {
  store?: ChannelProStore;
  books?: BooksStore;
}

export async function runBooksCommand(
  name: BooksCommandName,
  input: unknown,
  actor: string,
  deps: BooksDeps = {}
): Promise<CommandResult> {
  const store = deps.store || activeStore;
  const books = deps.books || activeBooksStore;
  return serialize(async () => {
    try {
      const [state, source] = await Promise.all([books.load(), loadSource(store)]);
      const res = runCommand(name, state, source, { now: new Date().toISOString(), actor, newId: (p) => `${p}_${randomUUID().slice(0, 12)}` }, input);
      // New products and parties must exist before their profiles are written,
      // and stock must actually move before a write-off is recorded.
      const before = res.effects.filter((e) => e.kind !== 'invoice.paid');
      const after = res.effects.filter((e) => e.kind === 'invoice.paid');
      for (const e of before) await applyEffect(store, e);
      await books.apply(res.mutations);
      for (const e of after) await applyEffect(store, e);
      return res;
    } catch (err) {
      throw toAppError(err);
    }
  });
}

export async function runBooksReport(name: BooksReportName, params: Record<string, unknown>, deps: BooksDeps = {}): Promise<unknown> {
  const store = deps.store || activeStore;
  const books = deps.books || activeBooksStore;
  try {
    const [state, source] = await Promise.all([books.load(), loadSource(store)]);
    return runReport(name, state, source, params);
  } catch (err) {
    throw toAppError(err);
  }
}

/**
 * Before an order is placed: convert alternate units (e.g. "2 Carton") into base
 * units, and run the credit check on the estimated order value.
 */
export async function prepareOrder(
  retailerId: string,
  items: { sku: string; quantity: number; unit?: string }[],
  deps: BooksDeps = {}
): Promise<{ items: { sku: string; quantity: number }[]; credit: CreditCheck | null }> {
  if (!Array.isArray(items)) return { items, credit: null };
  const store = deps.store || activeStore;
  const books = deps.books || activeBooksStore;
  try {
    const [state, source] = await Promise.all([books.load(), loadSource(store)]);
    let estimate = 0;
    const normalized = items.map((it) => {
      const product = source.products.find((p) => p.sku === it?.sku);
      if (!product || !it.unit) {
        if (product && Number.isFinite(it?.quantity)) estimate += product.unitPrice * Number(it.quantity);
        return { sku: it?.sku, quantity: it?.quantity };
      }
      const quantity = toBaseQty(state, product, Number(it.quantity), it.unit);
      estimate += product.unitPrice * quantity;
      return { sku: it.sku, quantity };
    });
    const credit = source.retailers.some((r) => r.id === retailerId) ? creditCheck(state, source, retailerId, estimate) : null;
    return { items: normalized, credit };
  } catch (err) {
    throw toAppError(err);
  }
}
