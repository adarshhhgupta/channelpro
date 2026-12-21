import { Account, addDays, formatInr, istDate, invoiceViews, retailerOutstanding, stockOf, WsData } from '../engines/workspace.engine';

/**
 * Read-only queries behind the MCP tools. They take an already-loaded WsData, which the caller
 * loads with `store.load(account.tenantId)` from the VERIFIED account - so no function here (and no
 * tool argument) can name another tenant.
 */

export const MAX_ROWS = 50;
const clampLimit = (n: unknown, fallback = 20) => Math.min(MAX_ROWS, Math.max(1, Math.floor(Number(n)) || fallback));

export function lowStockProducts(data: WsData, limit?: unknown) {
  const rows = data.products
    .filter((p) => p.active)
    .map((p) => ({ sku: p.sku, name: p.name, unit: p.unit, stock: stockOf(data, p.id), reorderLevel: p.reorderLevel }))
    .filter((p) => p.stock <= p.reorderLevel)
    .sort((a, b) => a.stock - a.reorderLevel - (b.stock - b.reorderLevel));
  return { count: rows.length, products: rows.slice(0, clampLimit(limit)) };
}

export function pendingDues(data: WsData, nowIso: string, opts: { minDaysOverdue?: unknown; limit?: unknown } = {}) {
  const today = istDate(nowIso);
  const minDays = Math.max(0, Math.floor(Number(opts.minDaysOverdue)) || 0);
  const invoices = invoiceViews(data, today);
  const rows = data.retailers
    .map((r) => {
      const mine = invoices.filter((i) => i.retailerId === r.id && i.outstanding > 0);
      const maxDaysOverdue = mine.reduce((m, i) => Math.max(m, i.daysOverdue), 0);
      const o = retailerOutstanding(data, r.id, today);
      return { shop: r.shopName, area: r.area, outstandingPaise: o.outstanding, outstanding: formatInr(o.outstanding), overduePaise: o.overdue, openInvoices: mine.length, maxDaysOverdue };
    })
    .filter((r) => r.outstandingPaise > 0 && r.maxDaysOverdue >= minDays)
    .sort((a, b) => b.outstandingPaise - a.outstandingPaise);
  const total = rows.reduce((t, r) => t + r.outstandingPaise, 0);
  return { shopsWithDues: rows.length, totalOutstandingPaise: total, totalOutstanding: formatInr(total), shops: rows.slice(0, clampLimit(opts.limit)) };
}

export function staffWorkload(data: WsData, nowIso: string) {
  const today = istDate(nowIso);
  const staff = data.accounts.filter((a) => a.role === 'staff' && a.active);
  return {
    date: today,
    staff: staff.map((s) => {
      const tasks = data.tasks.filter((t) => t.staffId === s.id);
      const open = tasks.filter((t) => t.status !== 'done');
      return {
        name: s.name,
        category: s.staffCategory,
        openTasks: open.length,
        overdueTasks: open.filter((t) => t.dueDate < today).length,
        completedLast7Days: tasks.filter((t) => t.status === 'done' && (t.completedAt || '') >= addDays(today, -7)).length,
        ordersOutForDelivery: data.orders.filter((o) => o.deliveryStaffId === s.id && o.status === 'out_for_delivery').length,
        checkedInToday: data.attendance.some((a) => a.staffId === s.id && a.date === today && a.checkIn),
      };
    }),
  };
}

/** Only owners may use the assistant's live-data tools. */
export function assertOwner(acc: Account): void {
  if (acc.role !== 'owner' || !acc.active) throw new Error('Forbidden: live data tools are available to workspace owners only');
}
