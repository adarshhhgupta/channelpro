#!/usr/bin/env bash
# Uses the live site the way a visitor does: wakes the server, logs in to the demo, opens the homepage.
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

# The demo renews itself once a day, just after the server starts, so give it a moment.
demo=$(curl -sf --max-time 60 "$API/api/ws/info" | jq -c '.demo') || fail "The server does not answer /api/ws/info"
today=$(TZ=Asia/Kolkata date +%F)
for try in $(seq 1 6); do
  view=$(jq -c '{email: .ownerEmail, password: .ownerPassword}' <<<"$demo" |
    curl -sf --max-time 60 -H 'Content-Type: application/json' -d @- "$API/api/ws/login" | jq -c '.view.dashboard | {today, salesToday, collectedToday, ordersToApprove}' || true)
  echo "Demo owner sees: ${view:-nothing}"
  jq -e --arg d "$today" '.today == $d and .salesToday > 0' <<<"${view:-null}" >/dev/null && break
  [ "$try" = 6 ] && fail "Logging in to the demo does not show today's figures"
  sleep 10
done

page=$(curl -sf --max-time 60 "$SITE/") || fail "The website does not open"
script=$(grep -o '/assets/index-[^"]*\.js' <<<"$page" | head -1 || true)
[ -n "$script" ] || fail "The website opens, but its app is missing from the page"
curl -sf --max-time 60 "$SITE$script" | grep -q "${API#https://}" || fail "The website is not connected to the live server"
echo "The website is up and connected"
