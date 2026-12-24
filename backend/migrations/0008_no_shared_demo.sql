-- The live demo now runs in each visitor's browser, so the sample company everybody shared is no longer
-- kept here. Its logins, records and connections go with it; no real distributor is marked as a demo.
DELETE FROM ws_tenants WHERE is_demo;
