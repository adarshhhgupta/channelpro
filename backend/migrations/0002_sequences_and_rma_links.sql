-- Atomic ID sequences so order, invoice, ledger, and RMA IDs are safe under concurrency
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

-- Link return_requests to return_batches for RMA batching & credit reconciliation
ALTER TABLE return_requests
  ADD COLUMN IF NOT EXISTS batch_id VARCHAR(64) REFERENCES return_batches(id);

-- Widen verified_by to hold full verifier names or emails
ALTER TABLE goods_receipts
  ALTER COLUMN verified_by TYPE VARCHAR(255);

-- Guarantee stock batch quantities never go negative at the database level
ALTER TABLE stock_batches
  DROP CONSTRAINT IF EXISTS stock_batches_quantity_nonneg;
ALTER TABLE stock_batches
  ADD CONSTRAINT stock_batches_quantity_nonneg CHECK (quantity >= 0);
