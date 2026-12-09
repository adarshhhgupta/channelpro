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
