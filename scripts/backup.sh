#!/usr/bin/env bash
# Makes an encrypted backup and proves it can be restored. A backup nobody has restored is only a hope.
#   SOURCE_URL   database to back up (read only); the address the app itself uses works as it is
#   RESTORE_URL  empty throwaway database for the restore test
#   PASSPHRASE   encryption passphrase, 16 characters or more
#   OUT          output file (default backup.dump.gpg)
# `backup.sh version` only checks the address and prints the database's major version.
set -euo pipefail
OUT="${OUT:-backup.dump.gpg}"
work="$(mktemp -d)"; trap 'rm -rf "$work"' EXIT
umask 077
fail() { echo "::error::$1" >&2; exit 1; }

# The backup tools are stricter about addresses than the app: an @ in the password or an option such as
# ?pgbouncer=true stops them. So take the address apart here. Never print it: the logs are public.
address="$(sed -E "s/^[[:space:]]*([A-Z_]+=)?[\"']?//; s/[\"']?[[:space:]]*\$//" <<<"${SOURCE_URL:-}")"
[[ "$address" =~ ^postgres(ql)?://[^:@/]+(:.*)?@[^@/]+/[^/?]+(\?.*)?$ ]] ||
  fail "BACKUP_DATABASE_URL is not a database address. Copy the value of DATABASE_URL from Render (channelpro-backend, Environment); it starts with postgres."
[[ "$address" != *"[YOUR-PASSWORD]"* ]] || fail "BACKUP_DATABASE_URL still says [YOUR-PASSWORD]. Copy the value of DATABASE_URL from Render instead; it has the real password."
address="${address#*://}"
who="${address%@*}"; where="${address##*@}"; where="${where%%\?*}"
decode() { printf '%b' "$(sed -E 's/\\/\\\\/g; s/%([0-9A-Fa-f]{2})/\\x\1/g' <<<"$1")"; }
user="$(decode "${who%%:*}")"; password=""; [[ "$who" != *:* ]] || password="$(decode "${who#*:}")"
host="${where%%/*}"; database="$(decode "${where#*/}")"; port=5432
[[ "$host" != *:* ]] || { port="${host##*:}"; host="${host%:*}"; }
ssl=prefer
case "$host" in
  # Port 6543 shares one connection between many programs, which a backup cannot work with; 5432 does not.
  *.pooler.supabase.com) ssl=require; port=5432 ;;
  *.supabase.co) ssl=require ;;
esac
source_db() { PGUSER="$user" PGPASSWORD="$password" PGHOST="$host" PGPORT="$port" PGDATABASE="$database" PGSSLMODE="$ssl" PGCONNECT_TIMEOUT=20 "$@"; }

if ! version="$(source_db psql -Atc 'SHOW server_version_num' 2>"$work/why")"; then
  if grep -qiE 'password|tenant or user|no pg_hba' "$work/why"; then
    fail "The database refused the login in BACKUP_DATABASE_URL. Copy DATABASE_URL from Render again."
  fi
  fail "Could not reach the database in BACKUP_DATABASE_URL. Is the Supabase project paused, or the address incomplete?"
fi
major=$((version / 10000))
if [ "${1:-}" = version ]; then echo "$major"; exit 0; fi

tools="$(pg_dump --version | grep -oE '[0-9]+' | head -1)"
[ "$tools" -ge "$major" ] || fail "The database is Postgres $major, but these backup tools are only version $tools."
# In a public repository anybody can download the encrypted file and try to guess the passphrase.
[ "${#PASSPHRASE}" -ge 16 ] || fail "BACKUP_PASSPHRASE is too short. Use at least 16 characters, for example five or six random words."

source_db pg_dump --format=custom --schema=public --no-owner --no-privileges --file="$work/db.dump"
# The highest s2k-count makes every guess at the passphrase as slow as possible.
gpg --batch --yes --quiet --pinentry-mode loopback --passphrase-fd 3 --symmetric --cipher-algo AES256 \
  --s2k-mode 3 --s2k-digest-algo SHA512 --s2k-count 65011712 --output "$OUT" "$work/db.dump" 3<<<"$PASSPHRASE"

# Restore from the encrypted file, so the passphrase and the file are both tested.
gpg --batch --quiet --pinentry-mode loopback --passphrase-fd 3 --decrypt --output "$work/check.dump" "$OUT" 3<<<"$PASSPHRASE"
psql "$RESTORE_URL" -qv ON_ERROR_STOP=1 -c 'CREATE SCHEMA IF NOT EXISTS extensions'
# (transaction_timeout is written by newer tools and unknown to Postgres 16 and older.)
# Supabase may keep the vector type in either schema; use the one the backup expects.
if pg_restore --schema-only -f - "$work/check.dump" | grep -q 'extensions\.vector'; then s=extensions; else s=public; fi
psql "$RESTORE_URL" -qv ON_ERROR_STOP=1 -c "CREATE EXTENSION IF NOT EXISTS vector SCHEMA $s"
pg_restore --no-owner --no-privileges -f - "$work/check.dump" | sed '/^CREATE SCHEMA public;$/d; /^SET transaction_timeout/d' | psql "$RESTORE_URL" -qv ON_ERROR_STOP=1 -o /dev/null

# Every row in the file must be in the restored database, and the workspaces must be among them.
saved="$(pg_restore --data-only -f - "$work/check.dump" | awk '/^COPY .* FROM stdin;$/ { c = 1; next } /^\\\.$/ { c = 0 } c { n++ } END { print n + 0 }')"
restored="$(psql "$RESTORE_URL" -Atc "SELECT coalesce(sum((xpath('/row/n/text()', query_to_xml(format('SELECT count(*) AS n FROM %I.%I', schemaname, tablename), false, true, '')))[1]::text::bigint), 0) FROM pg_tables WHERE schemaname = 'public'")"
tables="$(psql "$RESTORE_URL" -Atc "SELECT count(*) FROM pg_tables WHERE schemaname = 'public'")"
workspaces="$(psql "$RESTORE_URL" -Atc 'SELECT count(*) FROM ws_tenants')"
[ "$saved" = "$restored" ] || fail "Restore test failed: the backup holds $saved rows but $restored came back"
[ "$tables" -ge 10 ] && [ "$workspaces" -ge 1 ] || fail "Restore test failed: $tables tables and $workspaces workspaces came back"
echo "Backup restored and checked: $tables tables, $restored rows, $workspaces workspaces, $(du -h "$OUT" | cut -f1) encrypted"
