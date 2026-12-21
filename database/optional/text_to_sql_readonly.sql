-- OPTIONAL: read-only, tenant-scoped views + restricted role for the text-to-SQL feature.
--
-- This is deliberately NOT in database/migrations/: nothing applies it automatically, so it cannot
-- ride along with other pending production migrations. Apply it by hand when you want the feature:
--     psql "$DATABASE_URL" -f database/optional/text_to_sql_readonly.sql
-- then give the role a password and point TEXT_TO_SQL_DATABASE_URL at it (see docs/text-to-sql.md).
--
-- Isolation model: the role can read ONLY the tsql.* views. Every view filters on
-- current_setting('app.tenant_id', true), which the backend sets with set_config(...) inside each
-- request's transaction. If it is unset the setting is NULL and the views return no rows.
-- The model never writes or sees that setting.

CREATE SCHEMA IF NOT EXISTS tsql;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'channelpro_readonly') THEN
    CREATE ROLE channelpro_readonly NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT CONNECTION LIMIT 5;
  END IF;
END
$$;

CREATE OR REPLACE VIEW tsql.products AS
SELECT data->>'id' AS id, data->>'sku' AS sku, data->>'name' AS name, data->>'unit' AS unit,
       (data->>'sellingPrice')::numeric AS selling_price, (data->>'costPrice')::numeric AS cost_price,
       (data->>'reorderLevel')::numeric AS reorder_level, (data->>'gstRate')::numeric AS gst_rate,
       (data->>'active')::boolean AS active
FROM ws_records WHERE collection = 'products' AND tenant_id = current_setting('app.tenant_id', true);

CREATE OR REPLACE VIEW tsql.stock AS
SELECT data->>'productId' AS product_id, data->>'warehouseId' AS warehouse_id, (data->>'qty')::numeric AS qty
FROM ws_records WHERE collection = 'stock' AND tenant_id = current_setting('app.tenant_id', true);

CREATE OR REPLACE VIEW tsql.warehouses AS
SELECT data->>'id' AS id, data->>'name' AS name, data->>'location' AS location, (data->>'capacity')::numeric AS capacity
FROM ws_records WHERE collection = 'warehouses' AND tenant_id = current_setting('app.tenant_id', true);

CREATE OR REPLACE VIEW tsql.retailers AS
SELECT data->>'id' AS id, data->>'shopName' AS shop_name, data->>'ownerName' AS owner_name, data->>'area' AS area,
       (data->>'creditLimit')::numeric AS credit_limit, (data->>'creditDays')::numeric AS credit_days
FROM ws_records WHERE collection = 'retailers' AND tenant_id = current_setting('app.tenant_id', true);

CREATE OR REPLACE VIEW tsql.orders AS
SELECT data->>'id' AS id, data->>'number' AS number, data->>'retailerId' AS retailer_id, (data->>'total')::numeric AS total,
       data->>'status' AS status, NULLIF(data->>'createdAt', '')::timestamptz AS created_at,
       NULLIF(data->>'deliveredAt', '')::timestamptz AS delivered_at
FROM ws_records WHERE collection = 'orders' AND tenant_id = current_setting('app.tenant_id', true);

CREATE OR REPLACE VIEW tsql.invoices AS
SELECT data->>'id' AS id, data->>'number' AS number, data->>'orderId' AS order_id, data->>'retailerId' AS retailer_id,
       (data->>'amount')::numeric AS amount, NULLIF(data->>'date', '')::date AS invoice_date, NULLIF(data->>'dueDate', '')::date AS due_date
FROM ws_records WHERE collection = 'invoices' AND tenant_id = current_setting('app.tenant_id', true);

CREATE OR REPLACE VIEW tsql.payments AS
SELECT data->>'id' AS id, data->>'number' AS number, data->>'retailerId' AS retailer_id, (data->>'amount')::numeric AS amount,
       data->>'mode' AS mode, NULLIF(data->>'date', '')::date AS paid_on, data->>'status' AS status
FROM ws_records WHERE collection = 'payments' AND tenant_id = current_setting('app.tenant_id', true);

CREATE OR REPLACE VIEW tsql.payment_allocations AS
SELECT r.data->>'id' AS payment_id, a->>'invoiceId' AS invoice_id, (a->>'amount')::numeric AS amount
FROM ws_records r CROSS JOIN LATERAL jsonb_array_elements(COALESCE(r.data->'allocations', '[]'::jsonb)) AS a
WHERE r.collection = 'payments' AND r.tenant_id = current_setting('app.tenant_id', true);

-- Staff names/categories only: no phone, email or secret hash.
CREATE OR REPLACE VIEW tsql.staff AS
SELECT id, name, staff_category, active
FROM ws_accounts WHERE role = 'staff' AND tenant_id = current_setting('app.tenant_id', true);

CREATE OR REPLACE VIEW tsql.tasks AS
SELECT data->>'id' AS id, data->>'staffId' AS staff_id, data->>'title' AS title, NULLIF(data->>'dueDate', '')::date AS due_date,
       data->>'status' AS status, NULLIF(data->>'completedAt', '')::timestamptz AS completed_at
FROM ws_records WHERE collection = 'tasks' AND tenant_id = current_setting('app.tenant_id', true);

-- The role: SELECT on the views only, read-only sessions, short timeouts, search_path pinned to tsql.
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM channelpro_readonly;
REVOKE CREATE ON SCHEMA public FROM channelpro_readonly;
GRANT USAGE ON SCHEMA tsql TO channelpro_readonly;
GRANT SELECT ON ALL TABLES IN SCHEMA tsql TO channelpro_readonly;
ALTER ROLE channelpro_readonly SET search_path = tsql;
ALTER ROLE channelpro_readonly SET default_transaction_read_only = on;
ALTER ROLE channelpro_readonly SET statement_timeout = '5s';
ALTER ROLE channelpro_readonly SET idle_in_transaction_session_timeout = '10s';
