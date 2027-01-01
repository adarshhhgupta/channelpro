# Scripts

Both are Bash scripts. GitHub Actions runs them, and they also work by hand.

## `check-live.sh`

Uses the live site the way people do: wakes the server, checks that a made-up login is refused, asks for the demo's forecast and opens the pages. Runs every morning from [`daily-check.yml`](../.github/workflows/daily-check.yml).

```bash
scripts/check-live.sh
API=http://localhost:5000 SITE=http://localhost:3000 scripts/check-live.sh   # other addresses
```

Needs `curl` and `jq`. The last part looks for built files, so a site started with `npm run dev` does not pass it.

## `backup.sh`

Makes an encrypted backup, restores it into an empty database and compares the number of rows. Runs every night from [`backup.yml`](../.github/workflows/backup.yml), once its secrets are set.

| Variable | Meaning |
| :--- | :--- |
| `SOURCE_URL` | Database to back up. It is only read |
| `RESTORE_URL` | **Empty, throwaway** database for the restore test. Never a real one |
| `PASSPHRASE` | At least 16 characters. Without it the backup cannot be opened |
| `OUT` | Output file, `backup.dump.gpg` if not set |

Needs `psql`, `pg_dump`, `pg_restore` and `gpg`. The PostgreSQL tools must be at least as new as the database; `scripts/backup.sh version` prints the database's version.

Switching it on and opening a backup: [engineering notes](../docs/engineering.md#backups).
