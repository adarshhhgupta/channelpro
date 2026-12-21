# Text-to-SQL ("ask your data") — scaffold

`POST /api/ws/ask-data` turns an owner's question into SQL with Claude, validates it, and runs it on a
restricted database role. **Status: working scaffold, off by default, API only (no UI page yet).**

## Request flow

1. Owner calls `POST /api/ws/ask-data` with `{ "question": "..." }` and their workspace token
   (owner-only, 10 requests/minute per account, question max 500 chars).
2. Backend asks `ml_service` (`POST /text_to_sql`) for SQL, sending the view schema from
   `backend/src/textsql/schema.ts`. `ml_service` has **no database access**; it only returns text.
3. `backend/src/textsql/validator.ts` must accept it (see below), else `422` and nothing runs.
4. `backend/src/textsql/runner.ts` runs it as role `channelpro_readonly` and returns
   `{ sql, columns, rows, rowCount, truncated }` (max 200 rows).

## Guardrails (each layer holds on its own)

| Layer | Enforces |
|---|---|
| Tenant injection | The tenant is `req.wsAccount.tenantId` from the verified token. The runner sets it with `set_config('app.tenant_id', $1, true)` per transaction. It is never read from the question, the SQL or any request field. |
| Views | Role can `SELECT` only the `tsql.*` views. Each view filters `tenant_id = current_setting('app.tenant_id', true)`; unset → no rows. No access to `ws_records`, `ws_accounts`, or anything in `public`. Staff view exposes name/category only (no phone, email, secret hash). |
| Validator | Parses with `pgsql-ast-parser`: exactly **one** statement; must be SELECT / UNION / WITH-of-SELECT; relations restricted to the allow-list (or the query's own CTEs); functions restricted to a small allow-list (no `pg_sleep`, `set_config`, `pg_read_file`, ...); no table functions, no recursive CTEs, no `FOR UPDATE/SHARE`, no DML anywhere (including nested CTEs). Comments, `$` and `\` are refused outright because the parser and PostgreSQL's lexer could disagree on them. Unparsable input is rejected (fail closed). |
| Protocol | SQL is wrapped as `SELECT * FROM (...) q LIMIT $1` and sent with a bound parameter (extended protocol), which PostgreSQL refuses for multi-statement text. |
| Session | `BEGIN READ ONLY`, always `ROLLBACK`, `statement_timeout` 5 s, role has `default_transaction_read_only = on`, connection limit 5, separate pool. |
| Errors | Database error text is logged, never returned to the caller. |

## Enabling it (manual, one time)

The SQL lives in `database/optional/`, **not** `database/migrations/`, so no migration run applies it.

```bash
psql "$DATABASE_URL" -f database/optional/text_to_sql_readonly.sql
psql "$DATABASE_URL" -c "ALTER ROLE channelpro_readonly LOGIN PASSWORD '<strong password>'"
```

Then set on the backend: `TEXT_TO_SQL_DATABASE_URL=postgresql://channelpro_readonly:<password>@<same host>/<db>`
(Supabase: use the same pooler host with user `channelpro_readonly.<project-ref>`; session mode, port 5432).
On `ml_service`: `ANTHROPIC_API_KEY` (optional `TEXT_TO_SQL_MODEL`). Without `TEXT_TO_SQL_DATABASE_URL`
the endpoint answers `503`.

## Known limits / not done

- Only the Postgres store is supported (the in-memory store has no SQL engine).
- No UI page; no query history/audit table (rejections and failures are logged with the tenant id).
- Function allow-list is conservative; legitimate-but-unlisted functions get a 422.
- Views cast JSON fields (e.g. `::numeric`, `::date`); malformed stored data would make a query error.
- The model can still write a wrong-but-valid query; answers are only as good as the question and schema doc.
- Not yet reviewed by a security professional; treat as a scaffold until the Postgres tests have run in CI
  against your real Supabase setup.
