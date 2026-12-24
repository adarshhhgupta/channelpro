#!/usr/bin/env bash
# Uses the live site the way people do: wakes the server, tries a login, asks about the demo, opens the pages.
# Run every morning by .github/workflows/daily-check.yml; GitHub emails the owner when it fails.
set -euo pipefail
API=${API:-https://channelpro-backend.onrender.com}
SITE=${SITE:-https://channelpro-frontend.onrender.com}
fail() { echo "::error::$1"; exit 1; }

start=$SECONDS
for try in $(seq 1 12); do
  health=$(curl -s --max-time 90 "$API/api/health" || true)
  [ "$(jq -r '.status // empty' <<<"$health" 2>/dev/null)" = healthy ] && break
  [ "$try" = 12 ] && fail "The server or its database is down. If Supabase paused the project, open supabase.com and press Restore. Last answer: ${health:0:300}"
  sleep 15
done
echo "Server healthy after $((SECONDS - start)) s: $health"

# Logins come from the database. A made-up one has to be refused: any other answer means nobody can log in.
code=$(curl -s -o /dev/null -w '%{http_code}' --max-time 60 -H 'Content-Type: application/json' -d '{"email":"daily-check@channelpro.invalid","password":"made up 1"}' "$API/api/ws/login" || true)
[ "$code" = 401 ] || fail "Logging in does not work (answer: $code)"
echo "Logins work"

# The demo runs in the browser, but its forecast comes from the server.
visit=$(printf '{"id":"dailycheck%s","from":"%s","steps":[]}' "$(date +%s)" "$(date -u +%FT%T.000Z)")
token=$(curl -sf --max-time 60 -H 'Content-Type: application/json' -d "$visit" "$API/api/ws/demo" | jq -r .token) || fail "The server does not open the demo"
products=$(curl -sf --max-time 90 -H "Authorization: Bearer $token" "$API/api/ws/insights/forecast" | jq '.products | length') || fail "The forecast does not work"
[ "$products" -gt 0 ] || fail "The forecast is empty"
echo "The server forecasts $products products of the demo"

page=$(curl -sf --max-time 60 "$SITE/") || fail "The website does not open"
script=$(grep -o '/assets/index-[^"]*\.js' <<<"$page" | head -1 || true)
[ -n "$script" ] || fail "The website opens, but its app is missing from the page"
[[ "$(curl -sf --max-time 60 "$SITE$script")" == *"${API#https://}"* ]] || fail "The website is not connected to the live server"
for path in demo app; do
  [[ "$(curl -sf --max-time 60 "$SITE/$path")" == *"$script"* ]] || fail "$SITE/$path does not open. In Render, channelpro-frontend needs the rewrite rule /* to /index.html"
done
echo "The website is up and connected"
