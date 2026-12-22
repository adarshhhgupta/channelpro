-- Operations: audit trail, reliable delivery, idempotency and connected services. Additive only.

-- Who did what. Rows are hash-chained per tenant, and a trigger refuses edits, so tampering shows.
CREATE TABLE IF NOT EXISTS ws_audit (
    tenant_id VARCHAR(64) NOT NULL,
    seq BIGINT NOT NULL,
    at VARCHAR(30) NOT NULL,
    actor_id VARCHAR(64) NOT NULL,
    actor_name VARCHAR(120) NOT NULL,
    actor_role VARCHAR(20) NOT NULL,
    action VARCHAR(60) NOT NULL,
    detail JSONB NOT NULL,
    prev_hash CHAR(64) NOT NULL,
    hash CHAR(64) NOT NULL,
    PRIMARY KEY (tenant_id, seq)
);
CREATE OR REPLACE FUNCTION ws_audit_immutable() RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'The audit trail cannot be changed';
END;
$$ LANGUAGE plpgsql;
DROP TRIGGER IF EXISTS ws_audit_no_change ON ws_audit;
CREATE TRIGGER ws_audit_no_change BEFORE UPDATE OR DELETE ON ws_audit
  FOR EACH ROW EXECUTE FUNCTION ws_audit_immutable();

-- Transactional outbox: messages are saved in the same transaction as the change that caused them.
CREATE TABLE IF NOT EXISTS ws_outbox (
    id VARCHAR(160) PRIMARY KEY,
    tenant_id VARCHAR(64) NOT NULL,
    topic VARCHAR(40) NOT NULL,
    payload JSONB NOT NULL,
    status VARCHAR(12) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'working', 'done', 'dead')),
    attempts INT NOT NULL DEFAULT 0,
    due_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    last_error TEXT,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS ws_outbox_due_idx ON ws_outbox (due_at) WHERE status IN ('pending', 'working');

-- Webhook inbox: an event is recorded once however often the provider sends it.
CREATE TABLE IF NOT EXISTS ws_inbox (
    provider VARCHAR(20) NOT NULL,
    event_id VARCHAR(160) NOT NULL,
    tenant_id VARCHAR(64) NOT NULL,
    received_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    processed_at TIMESTAMP WITH TIME ZONE,
    PRIMARY KEY (provider, tenant_id, event_id)
);

-- A repeated tap or network retry returns the first result instead of doing the work twice.
CREATE TABLE IF NOT EXISTS ws_idempotency (
    tenant_id VARCHAR(64) NOT NULL,
    account_id VARCHAR(64) NOT NULL,
    key VARCHAR(80) NOT NULL,
    action VARCHAR(60) NOT NULL,
    result JSONB,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (tenant_id, account_id, key)
);
CREATE INDEX IF NOT EXISTS ws_idempotency_age_idx ON ws_idempotency (created_at);

-- Each distributor's own Razorpay / WhatsApp accounts. Secrets are AES-256-GCM encrypted by the app.
CREATE TABLE IF NOT EXISTS ws_integrations (
    tenant_id VARCHAR(64) NOT NULL REFERENCES ws_tenants(id) ON DELETE CASCADE,
    provider VARCHAR(20) NOT NULL CHECK (provider IN ('razorpay', 'whatsapp')),
    public JSONB NOT NULL DEFAULT '{}'::jsonb,
    sealed TEXT NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (tenant_id, provider)
);

-- Supabase publishes every table in "public" over its REST API unless row security is on. The backend
-- connects as the table owner, which row security does not restrict, so it keeps working; with no
-- policies, the public API gets nothing.
DO $$
DECLARE t RECORD;
BEGIN
  FOR t IN
    SELECT c.oid::regclass AS name FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p') AND NOT c.relrowsecurity
      AND pg_get_userbyid(c.relowner) = current_user
  LOOP
    EXECUTE format('ALTER TABLE %s ENABLE ROW LEVEL SECURITY', t.name);
  END LOOP;
END $$;
