#!/usr/bin/env bash
# Makes an encrypted backup and proves it can be restored. A backup nobody has restored is only a hope.
#   SOURCE_URL   database to back up (read only)
#   RESTORE_URL  empty throwaway database for the restore test
#   PASSPHRASE   encryption passphrase
#   OUT          output file (default backup.dump.gpg)
set -euo pipefail
OUT="${OUT:-backup.dump.gpg}"
work="$(mktemp -d)"; trap 'rm -rf "$work"' EXIT
umask 077

pg_dump "$SOURCE_URL" --format=custom --schema=public --no-owner --no-privileges --file="$work/db.dump"
gpg --batch --yes --quiet --pinentry-mode loopback --passphrase-fd 3 --symmetric --cipher-algo AES256 --output "$OUT" "$work/db.dump" 3<<<"$PASSPHRASE"

# Restore from the encrypted file, so the passphrase and the file are both tested.
gpg --batch --quiet --pinentry-mode loopback --passphrase-fd 3 --decrypt --output "$work/check.dump" "$OUT" 3<<<"$PASSPHRASE"
psql "$RESTORE_URL" -qv ON_ERROR_STOP=1 -c 'CREATE SCHEMA IF NOT EXISTS extensions'
# (transaction_timeout is written by newer tools and unknown to Postgres 16 and older.)
# Supabase may keep the vector type in either schema; use the one the backup expects.
if pg_restore --schema-only -f - "$work/check.dump" | grep -q 'extensions\.vector'; then s=extensions; else s=public; fi
psql "$RESTORE_URL" -qv ON_ERROR_STOP=1 -c "CREATE EXTENSION IF NOT EXISTS vector SCHEMA $s"
pg_restore --no-owner --no-privileges -f - "$work/check.dump" | sed '/^CREATE SCHEMA public;$/d; /^SET transaction_timeout/d' | psql "$RESTORE_URL" -qv ON_ERROR_STOP=1 -o /dev/null

tables="$(psql "$RESTORE_URL" -Atc "SELECT count(*) FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE'")"
rows="$(psql "$RESTORE_URL" -Atc "SELECT (SELECT count(*) FROM users) + (SELECT count(*) FROM products)")"
[ "$tables" -ge 10 ] && [ "$rows" -ge 1 ] || { echo "Restore test failed: $tables tables, $rows rows" >&2; exit 1; }
echo "Backup restored and checked: $tables tables, $(du -h "$OUT" | cut -f1) encrypted"
