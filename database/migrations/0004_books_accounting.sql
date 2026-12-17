-- ChannelPro Books: Tally-inspired accounting layer.
-- Money columns are BIGINT paise. Sales and purchase vouchers are derived from
-- invoices and goods receipts at read time, so only manual vouchers live here.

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
