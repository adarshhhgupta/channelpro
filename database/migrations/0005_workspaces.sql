-- ChannelPro Workspaces: one isolated workspace (tenant) per subscribed distributor.
-- Logins live in ws_accounts; everything else a workspace owns (products,
-- warehouses, shops, orders, bills, collections, tasks, attendance, reports…)
-- lives in ws_records as JSON documents keyed by (tenant, collection, id).
-- Every query is scoped by tenant_id taken from the signed-in user's token.

CREATE TABLE IF NOT EXISTS ws_tenants (
    id VARCHAR(64) PRIMARY KEY,
    code VARCHAR(20) NOT NULL UNIQUE,
    company_name VARCHAR(120) NOT NULL,
    owner_name VARCHAR(80) NOT NULL,
    phone VARCHAR(15) NOT NULL,
    city VARCHAR(80) NOT NULL DEFAULT '',
    state VARCHAR(60) NOT NULL DEFAULT '',
    gstin VARCHAR(15),
    plan VARCHAR(20) NOT NULL CHECK (plan IN ('starter', 'growth', 'enterprise')),
    status VARCHAR(10) NOT NULL CHECK (status IN ('trial', 'active')),
    trial_ends_at DATE NOT NULL,
    is_demo BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS ws_accounts (
    id VARCHAR(64) PRIMARY KEY,
    tenant_id VARCHAR(64) NOT NULL REFERENCES ws_tenants(id) ON DELETE CASCADE,
    role VARCHAR(20) NOT NULL CHECK (role IN ('owner', 'staff', 'retailer', 'manufacturer')),
    name VARCHAR(120) NOT NULL,
    email VARCHAR(120),
    phone VARCHAR(15),
    secret_hash VARCHAR(100) NOT NULL,
    staff_category VARCHAR(20) CHECK (staff_category IN ('labour', 'delivery', 'sales', 'collection', 'banking', 'supervisor')),
    ref_id VARCHAR(64),
    active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);
-- One owner account per email across ChannelPro; one active login per phone inside a workspace.
CREATE UNIQUE INDEX IF NOT EXISTS ws_accounts_email_uq ON ws_accounts (lower(email)) WHERE email IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS ws_accounts_phone_uq ON ws_accounts (tenant_id, phone) WHERE phone IS NOT NULL AND active;
CREATE INDEX IF NOT EXISTS ws_accounts_tenant_idx ON ws_accounts (tenant_id);

CREATE TABLE IF NOT EXISTS ws_records (
    tenant_id VARCHAR(64) NOT NULL REFERENCES ws_tenants(id) ON DELETE CASCADE,
    collection VARCHAR(32) NOT NULL,
    id VARCHAR(80) NOT NULL,
    data JSONB NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (tenant_id, collection, id)
);
