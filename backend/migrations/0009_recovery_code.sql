-- An owner who forgot the password can choose a new one with a recovery code they keep on paper or in
-- their phone. Only its hash is stored, so nobody can read the code here.
ALTER TABLE ws_accounts ADD COLUMN IF NOT EXISTS recovery_hash VARCHAR(64);
