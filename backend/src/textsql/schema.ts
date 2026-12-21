/**
 * The ONLY relations text-to-SQL may touch: tenant-scoped views in the `tsql` schema, created by
 * database/optional/text_to_sql_readonly.sql. Every view filters on
 * current_setting('app.tenant_id'), which the server sets per request - the model never supplies it.
 * Keep this in step with that SQL file (a test checks they match).
 */
export const TSQL_SCHEMA = 'tsql';

export const TSQL_VIEWS: Record<string, string> = {
  products: 'id, sku, name, unit, selling_price, cost_price, reorder_level, gst_rate, active',
  stock: 'product_id, warehouse_id, qty',
  warehouses: 'id, name, location, capacity',
  retailers: 'id, shop_name, owner_name, area, credit_limit, credit_days',
  orders: 'id, number, retailer_id, total, status, created_at, delivered_at',
  invoices: 'id, number, order_id, retailer_id, amount, invoice_date, due_date',
  payments: 'id, number, retailer_id, amount, mode, paid_on, status',
  payment_allocations: 'payment_id, invoice_id, amount',
  staff: 'id, name, staff_category, active',
  tasks: 'id, staff_id, title, due_date, status, completed_at',
};

export const ALLOWED_RELATIONS = new Set(Object.keys(TSQL_VIEWS));

/** Plain-text schema handed to the LLM. */
export const SCHEMA_DOC = [
  'PostgreSQL, read-only. Query ONLY these views (schema tsql). Each already contains just the current business\'s rows; never filter by tenant.',
  'Money columns are integers in paise (100 paise = 1 rupee). Dates are DATE/TIMESTAMPTZ.',
  ...Object.entries(TSQL_VIEWS).map(([name, cols]) => `tsql.${name}(${cols})`),
  'Notes: invoice outstanding = invoices.amount - COALESCE(SUM(payment_allocations.amount),0). orders.status in (placed, approved, out_for_delivery, delivered, cancelled). tasks.status in (todo, in_progress, done).',
].join('\n');
