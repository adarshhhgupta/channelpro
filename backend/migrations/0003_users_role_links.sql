-- Link user accounts to retailer/manufacturer entities for role-scoped authorization
ALTER TABLE users
  ADD COLUMN IF NOT EXISTS retailer_id VARCHAR(64) REFERENCES retailers(id);

ALTER TABLE users
  ADD COLUMN IF NOT EXISTS manufacturer_id VARCHAR(64) REFERENCES manufacturers(id);

-- Mark public demo accounts so /api/auth/demo-login is strictly restricted to demo users
ALTER TABLE users
  ADD COLUMN IF NOT EXISTS is_demo BOOLEAN NOT NULL DEFAULT FALSE;
