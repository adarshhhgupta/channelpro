# Database files

The tables themselves are created by [`backend/migrations`](../backend/migrations), in the order of the file names. The server applies new ones when it starts, unless `AUTO_MIGRATE=false`.

| File | What it is | Applied by |
| :--- | :--- | :--- |
| `seed.sql` | Sample data for the tables of the first version | `npm run db:seed` in `backend` |
| `optional/text_to_sql_readonly.sql` | Read-only views and a restricted role for [text-to-SQL](../docs/text-to-sql.md) | Only by hand |

## By hand

With `DATABASE_URL` set in `backend/.env`:

```bash
cd backend
npm run db:migrate
npm run db:seed
```

`npm run db:seed -- --reset` **empties the tables of the first version** before it fills them. Use it only on a test database.

The sample company of the live demo does not come from here. It is in `backend/src/engines/workspace.sample.ts`.
