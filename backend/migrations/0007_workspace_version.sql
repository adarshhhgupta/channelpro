-- Goes up by one with every change to a workspace. The server compares it to know whether the copy it
-- holds is current (so unchanged data is not sent again), and saves only if it has not moved meanwhile.
-- After editing a workspace's rows by hand, add one to its version, or wait ten minutes.
ALTER TABLE ws_tenants ADD COLUMN IF NOT EXISTS version BIGINT NOT NULL DEFAULT 1;
