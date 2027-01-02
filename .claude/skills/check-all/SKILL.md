---
name: check-all
description: Run the same checks as CI before committing a change to ChannelPro.
---

Run from the repository root. Stop at the first failure and fix it.

1. `cd backend && npm ci && npx tsc --noEmit && npm run build && npm test`
2. `cd frontend && npm ci && npx tsc --noEmit && npm run build && npm test`
3. Some files exist twice (backend and frontend). The `cmp` step in `.github/workflows/ci.yml` lists them. Change both copies together.
4. PostgreSQL tests are skipped unless `DATABASE_URL` is set. Use a throwaway local database, never the live one.

After pushing to `main`, check that both the `verify` and `deploy` jobs pass.
