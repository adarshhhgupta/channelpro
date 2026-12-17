-- Reference snapshot of the ChannelPro PostgreSQL + pgvector schema.
-- Canonical schema changes live in database/migrations/NNNN_*.sql.
-- Enable pgvector extension for RAG embeddings
CREATE EXTENSION IF NOT EXISTS vector;

-- Users table
CREATE TABLE IF NOT EXISTS users (
    id VARCHAR(64) PRIMARY KEY,
    name VARCHAR(255) NOT NULL,
    email VARCHAR(255) UNIQUE NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    role VARCHAR(32) NOT NULL CHECK (role IN ('distributor', 'retailer', 'warehouse_staff', 'manufacturer')),
    retailer_id VARCHAR(64) REFERENCES retailers(id),
    manufacturer_id VARCHAR(64) REFERENCES manufacturers(id),
    is_demo BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Manufacturers table
CREATE TABLE IF NOT EXISTS manufacturers (
    id VARCHAR(64) PRIMARY KEY,
    name VARCHAR(255) NOT NULL,
    contact_email VARCHAR(255),
    contact_phone VARCHAR(50),
    lead_time_days INT DEFAULT 7,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Retailers table
CREATE TABLE IF NOT EXISTS retailers (
    id VARCHAR(64) PRIMARY KEY,
    name VARCHAR(255) NOT NULL,
    contact_name VARCHAR(255),
    phone VARCHAR(50),
    city VARCHAR(100),
    payment_mode VARCHAR(32) NOT NULL CHECK (payment_mode IN ('prepaid-only', 'credit-limit', 'cash-on-delivery')),
    credit_limit NUMERIC(12, 2) DEFAULT 0.00,
    outstanding_balance NUMERIC(12, 2) DEFAULT 0.00,
    tier VARCHAR(20) DEFAULT 'silver',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Products table
CREATE TABLE IF NOT EXISTS products (
    sku VARCHAR(64) PRIMARY KEY,
    name VARCHAR(255) NOT NULL,
    category VARCHAR(100) NOT NULL,
    manufacturer_id VARCHAR(64) REFERENCES manufacturers(id),
    unit_price NUMERIC(10, 2) NOT NULL,
    cost_price NUMERIC(10, 2) NOT NULL,
    reorder_point INT NOT NULL DEFAULT 50,
    safety_stock INT NOT NULL DEFAULT 20,
    unit_of_measure VARCHAR(20) DEFAULT 'Units',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Stock Batches (FEFO/FIFO tracking)
CREATE TABLE IF NOT EXISTS stock_batches (
    id VARCHAR(64) PRIMARY KEY,
    sku VARCHAR(64) REFERENCES products(sku),
    quantity INT NOT NULL CHECK (quantity >= 0),
    received_date DATE NOT NULL,
    expiry_date DATE,
    source_goods_receipt_id VARCHAR(64),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Stock Movements (Canonical ledger source of truth)
CREATE TABLE IF NOT EXISTS stock_movements (
    id VARCHAR(64) PRIMARY KEY,
    sku VARCHAR(64) REFERENCES products(sku),
    type VARCHAR(10) NOT NULL CHECK (type IN ('IN', 'OUT')),
    delta INT NOT NULL,
    balance_after INT NOT NULL,
    reference_type VARCHAR(50) NOT NULL CHECK (reference_type IN ('goods_receipt', 'order', 'adjustment', 'rma_return')),
    reference_id VARCHAR(64) NOT NULL,
    reference_label VARCHAR(255),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Purchase Orders (Distributor -> Manufacturer)
CREATE TABLE IF NOT EXISTS purchase_orders (
    id VARCHAR(64) PRIMARY KEY,
    manufacturer_id VARCHAR(64) REFERENCES manufacturers(id),
    sku VARCHAR(64) REFERENCES products(sku),
    ordered_qty INT NOT NULL,
    status VARCHAR(32) NOT NULL CHECK (status IN ('drafted', 'sent', 'dispatched', 'in_transit', 'arrived', 'verified')),
    auto_generated BOOLEAN DEFAULT FALSE,
    estimated_arrival DATE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Goods Receipts (Inbound Manufacturer verification)
CREATE TABLE IF NOT EXISTS goods_receipts (
    id VARCHAR(64) PRIMARY KEY,
    po_id VARCHAR(64) REFERENCES purchase_orders(id),
    sku VARCHAR(64) REFERENCES products(sku),
    ordered_qty INT NOT NULL,
    received_qty INT NOT NULL,
    discrepancy INT NOT NULL, -- received_qty - ordered_qty
    status VARCHAR(32) NOT NULL CHECK (status IN ('pending', 'verified', 'discrepancy_flagged')),
    verified_by VARCHAR(255),
    received_date TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Orders (Retailer -> Distributor)
CREATE TABLE IF NOT EXISTS orders (
    id VARCHAR(64) PRIMARY KEY,
    retailer_id VARCHAR(64) REFERENCES retailers(id),
    status VARCHAR(32) NOT NULL CHECK (status IN ('placed', 'payment_check', 'held', 'approved', 'dispatched', 'delivered')),
    payment_mode VARCHAR(32) NOT NULL,
    total_amount NUMERIC(12, 2) NOT NULL,
    hold_reason VARCHAR(255),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Order Items
CREATE TABLE IF NOT EXISTS order_items (
    id VARCHAR(64) PRIMARY KEY,
    order_id VARCHAR(64) REFERENCES orders(id) ON DELETE CASCADE,
    sku VARCHAR(64) REFERENCES products(sku),
    requested_qty INT NOT NULL,
    allocated_qty INT NOT NULL,
    unit_price NUMERIC(10, 2) NOT NULL,
    subtotal NUMERIC(12, 2) NOT NULL
);

-- Invoices
CREATE TABLE IF NOT EXISTS invoices (
    id VARCHAR(64) PRIMARY KEY,
    order_id VARCHAR(64) REFERENCES orders(id),
    retailer_id VARCHAR(64) REFERENCES retailers(id),
    amount NUMERIC(12, 2) NOT NULL,
    status VARCHAR(32) NOT NULL CHECK (status IN ('paid', 'overdue', 'bad_debt', 'pending')),
    due_date DATE NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Payments
CREATE TABLE IF NOT EXISTS payments (
    id VARCHAR(64) PRIMARY KEY,
    invoice_id VARCHAR(64) REFERENCES invoices(id),
    retailer_id VARCHAR(64) REFERENCES retailers(id),
    amount NUMERIC(12, 2) NOT NULL,
    payment_method VARCHAR(50) DEFAULT 'Bank Transfer',
    paid_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Credit Ledger
CREATE TABLE IF NOT EXISTS credit_ledger (
    retailer_id VARCHAR(64) PRIMARY KEY REFERENCES retailers(id),
    credit_limit NUMERIC(12, 2) NOT NULL,
    outstanding_balance NUMERIC(12, 2) NOT NULL,
    available_credit NUMERIC(12, 2) GENERATED ALWAYS AS (credit_limit - outstanding_balance) STORED,
    last_updated TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Exceptions (Payment & Credit Limit Override Audit Trail)
CREATE TABLE IF NOT EXISTS exceptions (
    id VARCHAR(64) PRIMARY KEY,
    order_id VARCHAR(64) REFERENCES orders(id),
    retailer_id VARCHAR(64) REFERENCES retailers(id),
    requested_by VARCHAR(255) NOT NULL,
    reason TEXT NOT NULL,
    amount NUMERIC(12, 2) NOT NULL,
    status VARCHAR(32) NOT NULL CHECK (status IN ('pending', 'approved', 'declined')),
    approved_by VARCHAR(255),
    approved_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Damaged Goods Return Requests (Retailer -> Warehouse)
CREATE TABLE IF NOT EXISTS return_requests (
    id VARCHAR(64) PRIMARY KEY,
    retailer_id VARCHAR(64) REFERENCES retailers(id),
    sku VARCHAR(64) REFERENCES products(sku),
    quantity INT NOT NULL CHECK (quantity >= 0),
    reason VARCHAR(255) NOT NULL,
    evidence_photo_url TEXT,
    batch_id VARCHAR(64) REFERENCES return_batches(id),
    status VARCHAR(32) NOT NULL CHECK (status IN ('reported', 'verified', 'batched', 'shipped', 'credited')),
    reported_date TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Manufacturer Return Batches
CREATE TABLE IF NOT EXISTS return_batches (
    id VARCHAR(64) PRIMARY KEY,
    manufacturer_id VARCHAR(64) REFERENCES manufacturers(id),
    item_count INT NOT NULL DEFAULT 0,
    total_value NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
    status VARCHAR(32) NOT NULL CHECK (status IN ('open', 'shipped', 'reconciled')),
    shipped_date TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Credit Notes (Manufacturer -> Distributor)
CREATE TABLE IF NOT EXISTS credit_notes (
    id VARCHAR(64) PRIMARY KEY,
    batch_id VARCHAR(64) REFERENCES return_batches(id),
    manufacturer_id VARCHAR(64) REFERENCES manufacturers(id),
    amount NUMERIC(12, 2) NOT NULL,
    status VARCHAR(32) NOT NULL CHECK (status IN ('issued', 'reconciled')),
    issued_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Complaint Intelligence Log
CREATE TABLE IF NOT EXISTS complaints (
    id VARCHAR(64) PRIMARY KEY,
    retailer_id VARCHAR(64) REFERENCES retailers(id),
    text TEXT NOT NULL,
    urgency_label VARCHAR(32) NOT NULL CHECK (urgency_label IN ('high_defect', 'routine')),
    fault_origin_label VARCHAR(50) NOT NULL CHECK (fault_origin_label IN ('manufacturing_defect', 'delivery_handling', 'packaging_issue')),
    escalated_to_manufacturer BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Discount Rules & Live Aging Coupons
CREATE TABLE IF NOT EXISTS discount_rules (
    id VARCHAR(64) PRIMARY KEY,
    min_age_days INT NOT NULL,
    max_age_days INT NOT NULL,
    discount_percent NUMERIC(5, 2) NOT NULL,
    description VARCHAR(255)
);

CREATE TABLE IF NOT EXISTS coupons (
    code VARCHAR(64) PRIMARY KEY,
    sku VARCHAR(64) REFERENCES products(sku),
    discount_percent NUMERIC(5, 2) NOT NULL,
    min_order_qty INT DEFAULT 10,
    valid_from DATE NOT NULL,
    valid_to DATE NOT NULL,
    is_active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- RAG Vector Database Table
CREATE TABLE IF NOT EXISTS document_chunks (
    id VARCHAR(64) PRIMARY KEY,
    source_doc VARCHAR(255) NOT NULL,
    section_title VARCHAR(255) NOT NULL,
    manufacturer_id VARCHAR(64) REFERENCES manufacturers(id),
    chunk_text TEXT NOT NULL,
    embedding vector(384) -- standard bge-small / all-MiniLM-L6-v2 dimension
);

-- Atomic ID sequences
CREATE SEQUENCE IF NOT EXISTS order_seq START WITH 2230;
CREATE SEQUENCE IF NOT EXISTS invoice_seq START WITH 8810;
CREATE SEQUENCE IF NOT EXISTS exception_seq START WITH 410;
CREATE SEQUENCE IF NOT EXISTS stock_movement_seq START WITH 100;
CREATE SEQUENCE IF NOT EXISTS stock_batch_seq START WITH 200;
CREATE SEQUENCE IF NOT EXISTS goods_receipt_seq START WITH 1010;
CREATE SEQUENCE IF NOT EXISTS po_seq START WITH 910;
CREATE SEQUENCE IF NOT EXISTS return_seq START WITH 110;
CREATE SEQUENCE IF NOT EXISTS return_batch_seq START WITH 10;
CREATE SEQUENCE IF NOT EXISTS credit_note_seq START WITH 100;
CREATE SEQUENCE IF NOT EXISTS payment_seq START WITH 100;

-- ===== 0004_books_accounting.sql (Tally-style books) =====

-- Indian financial year label for a date, e.g. 2026-12-17 -> '26-27'
CREATE OR REPLACE FUNCTION books_fy(d DATE) RETURNS TEXT AS $$
  SELECT CASE WHEN EXTRACT(MONTH FROM d) >= 4
    THEN to_char(d, 'YY') || '-' || to_char(d + INTERVAL '1 year', 'YY')
    ELSE to_char(d - INTERVAL '1 year', 'YY') || '-' || to_char(d, 'YY')
  END;
$$ LANGUAGE SQL IMMUTABLE;

CREATE TABLE IF NOT EXISTS books_settings (
    id SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
    locked_until DATE,
    company_name VARCHAR(255) NOT NULL DEFAULT 'Shree Ganesh Distributors',
    company_gstin VARCHAR(15) NOT NULL DEFAULT '29AAKFS1234M1ZT',
    company_state VARCHAR(100) NOT NULL DEFAULT 'Karnataka',
    default_credit_days INT NOT NULL DEFAULT 15 CHECK (default_credit_days BETWEEN 0 AND 365)
);

-- Party masters: GST registration, place of supply and credit terms
CREATE TABLE IF NOT EXISTS party_profiles (
    retailer_id VARCHAR(64) PRIMARY KEY REFERENCES retailers(id) ON DELETE CASCADE,
    gstin VARCHAR(15),
    state VARCHAR(100),
    credit_days INT CHECK (credit_days BETWEEN 0 AND 365),
    block_on_overdue BOOLEAN NOT NULL DEFAULT FALSE
);

-- Item masters: HSN, GST rate and an alternate unit (e.g. 1 Carton = 24 Packs)
CREATE TABLE IF NOT EXISTS item_profiles (
    sku VARCHAR(64) PRIMARY KEY REFERENCES products(sku) ON DELETE CASCADE,
    hsn VARCHAR(8),
    gst_rate NUMERIC(5, 2),
    alt_unit VARCHAR(20),
    alt_conversion INT CHECK (alt_conversion IS NULL OR alt_conversion >= 2),
    CHECK ((alt_unit IS NULL) = (alt_conversion IS NULL))
);

CREATE TABLE IF NOT EXISTS godowns (
    id VARCHAR(64) PRIMARY KEY,
    name VARCHAR(120) NOT NULL UNIQUE,
    location VARCHAR(255) NOT NULL DEFAULT ''
);

-- Stock placed outside the main godown; the main godown holds the remainder
CREATE TABLE IF NOT EXISTS godown_stock (
    godown_id VARCHAR(64) REFERENCES godowns(id) ON DELETE CASCADE,
    sku VARCHAR(64) REFERENCES products(sku) ON DELETE CASCADE,
    qty INT NOT NULL,
    PRIMARY KEY (godown_id, sku)
);

CREATE TABLE IF NOT EXISTS cost_centres (
    id VARCHAR(64) PRIMARY KEY,
    name VARCHAR(120) NOT NULL UNIQUE,
    category VARCHAR(20) NOT NULL CHECK (category IN ('Salesman', 'Route', 'Other'))
);

CREATE TABLE IF NOT EXISTS order_cost_centres (
    order_id VARCHAR(64) REFERENCES orders(id) ON DELETE CASCADE,
    cost_centre_id VARCHAR(64) REFERENCES cost_centres(id) ON DELETE CASCADE,
    PRIMARY KEY (order_id, cost_centre_id)
);

CREATE TABLE IF NOT EXISTS vouchers (
    id VARCHAR(64) PRIMARY KEY,
    number VARCHAR(40) NOT NULL UNIQUE,
    type VARCHAR(20) NOT NULL CHECK (type IN ('receipt', 'payment', 'credit_note', 'debit_note', 'journal', 'stock_journal')),
    date DATE NOT NULL,
    party_ledger VARCHAR(80),
    amount BIGINT NOT NULL CHECK (amount >= 0),
    narration TEXT NOT NULL DEFAULT '',
    cost_centre_id VARCHAR(64) REFERENCES cost_centres(id),
    status VARCHAR(12) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'cancelled')),
    created_by VARCHAR(255) NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    cancelled_at TIMESTAMP WITH TIME ZONE,
    cancel_reason TEXT,
    on_account BIGINT NOT NULL DEFAULT 0 CHECK (on_account >= 0),
    items JSONB NOT NULL DEFAULT '[]'::jsonb,
    meta JSONB NOT NULL DEFAULT '{}'::jsonb
);
CREATE INDEX IF NOT EXISTS vouchers_date_idx ON vouchers (date);
CREATE INDEX IF NOT EXISTS vouchers_party_idx ON vouchers (party_ledger);
CREATE UNIQUE INDEX IF NOT EXISTS vouchers_bank_ref_uq
  ON vouchers ((meta->>'bankRef')) WHERE status = 'active' AND meta ? 'bankRef';

CREATE TABLE IF NOT EXISTS voucher_entries (
    voucher_id VARCHAR(64) REFERENCES vouchers(id) ON DELETE CASCADE,
    line_no INT NOT NULL,
    ledger VARCHAR(80) NOT NULL,
    debit BIGINT NOT NULL DEFAULT 0 CHECK (debit >= 0),
    credit BIGINT NOT NULL DEFAULT 0 CHECK (credit >= 0),
    CHECK (NOT (debit > 0 AND credit > 0)),
    PRIMARY KEY (voucher_id, line_no)
);
CREATE INDEX IF NOT EXISTS voucher_entries_ledger_idx ON voucher_entries (ledger);

-- Bill-wise allocation of receipts and credit notes against invoices
CREATE TABLE IF NOT EXISTS bill_allocations (
    voucher_id VARCHAR(64) REFERENCES vouchers(id) ON DELETE CASCADE,
    invoice_id VARCHAR(64) REFERENCES invoices(id) ON DELETE CASCADE,
    amount BIGINT NOT NULL CHECK (amount > 0),
    PRIMARY KEY (voucher_id, invoice_id)
);

-- Double entry enforced by the database too: every voucher's lines must balance
-- by the end of the transaction that writes them.
CREATE OR REPLACE FUNCTION books_check_balanced() RETURNS TRIGGER AS $$
DECLARE
  vid VARCHAR(64) := COALESCE(NEW.voucher_id, OLD.voucher_id);
  dr BIGINT;
  cr BIGINT;
BEGIN
  SELECT COALESCE(SUM(debit), 0), COALESCE(SUM(credit), 0) INTO dr, cr
  FROM voucher_entries WHERE voucher_id = vid;
  IF dr <> cr THEN
    RAISE EXCEPTION 'Voucher % is not balanced (debit %, credit %)', vid, dr, cr;
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS voucher_entries_balanced ON voucher_entries;
CREATE CONSTRAINT TRIGGER voucher_entries_balanced
  AFTER INSERT OR UPDATE OR DELETE ON voucher_entries
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION books_check_balanced();

-- Append-only audit trail
CREATE TABLE IF NOT EXISTS books_audit_log (
    id VARCHAR(64) PRIMARY KEY,
    at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    actor VARCHAR(255) NOT NULL,
    action VARCHAR(40) NOT NULL,
    entity_type VARCHAR(40) NOT NULL,
    entity_id VARCHAR(80) NOT NULL,
    summary TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS books_audit_at_idx ON books_audit_log (at DESC);

CREATE OR REPLACE FUNCTION books_audit_immutable() RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'The audit log is append-only';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS books_audit_no_change ON books_audit_log;
CREATE TRIGGER books_audit_no_change
  BEFORE UPDATE OR DELETE ON books_audit_log
  FOR EACH ROW EXECUTE FUNCTION books_audit_immutable();

-- Write-offs post OUT movements as 'adjustment' (already allowed); IN adjustments
-- are used when a write-off is cancelled.
