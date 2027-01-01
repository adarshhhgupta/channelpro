# Contributing

Bug reports, ideas and pull requests are welcome.

## Set up

Follow [Run it on your computer](README.md#run-it-on-your-computer). You need Node.js 20, and Python 3.10 only for `ml_service`. A database is optional.

Use `npm run dev` while you work on a change. `npm run live` in `frontend` talks to the live server, and what you do there is real.

## Where things are

| Folder | Holds |
| :--- | :--- |
| `frontend` | React web app and the Android project |
| `backend` | Express API, business rules, machine learning and migrations |
| `ml_service` | Optional Python AI service |
| `docs` | [Engineering notes](docs/engineering.md) and [text-to-SQL](docs/text-to-sql.md) |
| `scripts` | Backup and the check of the live site |

## Files that exist twice

The server and the browser demo run the same rules. CI fails if the copies differ, so change both:

| Backend (`backend/src/engines`) | Frontend (`frontend/src/workspace`) |
| :--- | :--- |
| `workspace.engine.ts` | `engine.ts` |
| `plans.ts` | `plans.ts` |
| `logins.ts` | `logins.ts` |
| `workspace.sample.ts` | `sample.ts` (only the import of the engine differs) |

## Before you open a pull request

```bash
cd backend && npx tsc --noEmit && npm test
cd frontend && npx tsc --noEmit && npm test
cd ml_service && python -m pytest     # if you changed it
```

- Keep a pull request to one subject.
- Change the database with a new file in `backend/migrations`, not by editing an old one.
- The homepage has a download limit of 110 KB, which CI checks.
- Never commit `.env` files, keys or real customer data.

Commit messages follow the style of the history: `feat(frontend): ...`, `fix(backend): ...`, `docs: ...`, `chore: ...`.

A push to `main` is deployed once all checks pass.
