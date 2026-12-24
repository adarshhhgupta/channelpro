# Engineering notes

What each hard part does, why, and how it is checked. Figures come from the automated tests, which
use generated data; they are not results from real distributors.

## Staying up

| Risk | What happens |
|---|---|
| A route throws or a promise is forgotten | Caught, reported with a request id, answered with 500. The process stays up. |
| Database unreachable | `/api/health` stays 200 ("degraded") so Render does not restart a working server; users get 503 "try again" and stay logged in; it reconnects by itself. |
| A broken version is deployed | Health is 503 until migrations succeed, so Render keeps the previous version live. |
| Heavy calculation | Runs on a worker thread with a memory limit and a 45 s timeout. If it dies, only that request fails. |
| Traffic spike | Per-IP rate limits, plus load shedding when the event loop falls behind. |
| Slow or dead outside service | Deadline + circuit breaker (Razorpay, WhatsApp, assistant). |

`npm run test:crash` attacks the compiled server in all these ways, on every push.

## Data that cannot go wrong twice

- **Versioned saves** (optimistic concurrency): every workspace has a version number. A save is one SQL statement that applies only if the version is still the one its changes were computed from; otherwise it reads again and recomputes. Approvals sent through two servers at once, for stock that covers 4 of 8 orders, give exactly 4.
- **Idempotency keys**: a repeated tap or network retry returns the first result.
- **Transactional outbox**: outgoing messages commit with the change that caused them, then retry with exponential backoff and jitter (`FOR UPDATE SKIP LOCKED`, leases, dead-letter after 8 tries).
- **Payments**: HMAC-verified webhooks, inbox de-duplication, a payment id derived from the gateway's id, and a reconciler every 10 minutes for lost webhooks. Ten simultaneous copies of one webhook book one payment.
- **Audit trail**: per-workspace SHA-256 hash chain; a trigger refuses edits, and `/api/ws/audit/verify` finds tampering.
- **Hash indexes** in the workspace engine replaced O(bills × payments) scans: 1,657 ms to 46 ms for 6,000 bills.

## Speed when the database is far away (`backend/src/repositories/workspace.store.ts`)

The server is in Oregon and the database in Mumbai, about 0.2 seconds per trip. What a request costs is
how many trips it makes, so:

- **Reading is one trip.** The query sends our version number and returns the data only if it has moved on. Otherwise the copy in memory is used (limited in size, shared read-only, dropped after 10 minutes).
- **Saving is that trip and one more**, however much changes: records, logins, history entry, outgoing messages and the idempotency key go in a single all-or-nothing statement.
- **Open tabs** ask for news every 25 seconds with `If-None-Match`; when nothing changed the answer is an empty 304. This also keeps a free Supabase project within its monthly data allowance.
- **Starting** checks for new migrations in one trip, and libraries only a few people need load on first use.

Measured with the compiled server limited to a tenth of a processor (Render's free plan) and a wire
220 ms long to the database:

| | Before | After |
|---|---|---|
| Server start | 15.6 s | 2.7 s |
| Record an expense | 4.1 s, 19 trips | 0.5 s, 2 trips |
| Mark 63 notifications read | 10.0 s, 45 trips | 0.5 s, 2 trips |
| Approve an order | 5.3 s, 24 trips | 0.5 s, 2 trips |

Moving the server next to the database would help further: Render cannot move a service, but a new one
can be created in Singapore.

## The first visit

The free server sleeps after 15 quiet minutes. The homepage wakes it on opening (`frontend/src/lib/wake.ts`),
the demo does not need it at all, and a login entered early goes through by itself. The homepage downloads
85 KB (it was 384 KB): the apps behind it load while people read, and CI fails if it grows past 110 KB.

`.github/workflows/daily-check.yml` uses the live site every morning and emails you if anything is broken. That
daily use should also stop Supabase pausing the free project after a quiet week. GitHub switches scheduled
workflows off after 60 days without a commit, and emails first.

## The live demo (`frontend/src/workspace/demo.ts`)

The demo is the real app, not a copy of it. Every screen gets its data through one interface; for an account
the server is behind it, for the demo the same rule engine runs in the browser.

- **A visit is a start time and a list of steps.** The sample company is built from the start time by replaying real commands, so "today" is never empty. Ids and times come from the steps, so the same visit gives the same company everywhere: after a reload, in a second tab, and on the server.
- **The server only thinks along.** Forecast, risk, routes and questions need it. The browser sends the visit, the server replays it in memory (at most 3,000 steps, 40 visits, two hours) and answers for that company. Nothing of it reaches the database, and a visit cannot connect payment or WhatsApp accounts.
- **A visitor's own login is not touched**, so looking around never signs anybody out of their business.

## The yard (`frontend/src/components/yard`)

`board.ts` turns the owner's data into a list of what stands where. `motion.ts` compares it with what is there
and plans the way: a checked-in truck throws its boxes on the rack and leaves, an approved slip is stamped and
becomes a crate. Whatever happens, in whatever order and however fast, everything must end up where the list
says, and nothing may jump. A test runs random working days through the real rules and checks both after every
step; 4,500 of them (720,000 changes) pass. The canvas only draws. What can be pressed is a real button on top.

## Machine learning (`backend/src/ml`, no ML libraries)

- **Demand forecast**: moving average, exponential smoothing, damped trend, TSB (intermittent demand), a naive baseline and a histogram gradient-boosted-tree model trained across products compete per product in a rolling-origin backtest. The model is picked on older test weeks and its error reported on newer ones, so the figure shown is not flattering. Ranges and safety stock use split conformal prediction.
  On generated demand, 4 unseen weeks: 28.9% error against 38.1% for "same as last week"; the 80% range held 79% of the time.
- **Unusual orders**: Isolation Forest, then a robust z-score test so every alert can be explained.
- **Late payment**: logistic regression (Newton's method, L2) using only facts known on the bill's date, tested on later bills. Used only when it beats the shop's plain average; otherwise the average is used and the screen says so.
- **Question router**: naive Bayes picks live data (free), text-to-SQL or the language model. 18 of 19 unseen test questions routed correctly.

## Assistant and its cost

Everyday questions are answered from live data and policy questions from the documents (BM25 with
English and Hinglish synonyms, quoting the passage). Neither uses paid AI, so the default cost is zero.
The bundled policies are samples: replace them in `backend/src/services/policy.ts`.

To add a language model, set the same long random `ASSISTANT_KEY` on both Render services and
`ANTHROPIC_API_KEY` on `channelpro-ml`. The AI service refuses anyone without that key, visitors to
the demo never reach it, and `LLM_DAILY_MAX` (default 100) caps paid calls per day. The count
restarts with the server, so set a monthly spend limit in the Anthropic console too.

## Delivery routes (`backend/src/optim/vrp.ts`)

Capacitated vehicle routing: Clarke-Wright savings, then 2-opt, relocate and swap, then iterated local
search under a time limit, then Held-Karp for the exact order of routes up to 11 stops. Tests compare
it with brute force on small cases. Distances are straight lines × 1.35, not live traffic.

## Backups

`.github/workflows/backup.yml` runs nightly: dump, AES-256 encrypt, restore into a throwaway database,
keep 30 days. **It is off until two repository secrets exist** (GitHub → Settings → Secrets and variables →
Actions), and until then its backup job shows as skipped:

- `BACKUP_DATABASE_URL`: the value of `DATABASE_URL` in Render (channelpro-backend → Environment), exactly as it is
- `BACKUP_PASSPHRASE`: five or six random words, at least 16 characters. The repository is public, so anybody signed in to GitHub can download the encrypted file and try to guess it. **Store it somewhere else too**; without it backups cannot be opened.

Then Actions → Database backup → Run workflow, and check that "Back up and test the restore" is green.

Open one: `gpg --decrypt file.dump.gpg > db.dump`, then `pg_restore --no-owner -d <database> db.dump`.

## Known limits

- A workspace is loaded whole for each request. Fine for thousands of bills; past roughly 50,000 records it needs per-collection loading or paging.
- Refunds made in Razorpay are not booked automatically.
- WhatsApp sends replies only. Messages we start (reminders) need templates approved by Meta.
- Plan subscriptions for ChannelPro itself are not billed online.
