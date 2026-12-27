<div align="center">

<h1>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/logo/channelpro-dark.svg" />
    <img src="docs/logo/channelpro.svg" alt="ChannelPro" height="76" />
  </picture>
</h1>

**Runs a distributor's whole day: orders, godown, deliveries, collections and the team.**

For every distribution business in India

[Website](https://channelpro-frontend.onrender.com) · [Live demo](https://channelpro-frontend.onrender.com/demo) · [API health](https://channelpro-backend.onrender.com/api/health) · [Report a bug](https://github.com/adarshhhgupta/channelpro/issues)

[![CI](https://github.com/adarshhhgupta/channelpro/actions/workflows/ci.yml/badge.svg)](https://github.com/adarshhhgupta/channelpro/actions/workflows/ci.yml)
[![Live demo](https://img.shields.io/badge/demo-open_it-2F7D5B?style=flat-square)](https://channelpro-frontend.onrender.com/demo)
[![React](https://img.shields.io/badge/React-18-61DAFB?style=flat-square&logo=react&logoColor=black)](https://react.dev/)
[![Node.js](https://img.shields.io/badge/Node.js-Express%20%2B%20TypeScript-339933?style=flat-square&logo=nodedotjs&logoColor=white)](https://expressjs.com/)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-4169E1?style=flat-square&logo=postgresql&logoColor=white)](https://www.postgresql.org/)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg?style=flat-square)](LICENSE)

<br />

<img src="docs/dashboard.png" alt="The owner's yard in 3D: a truck at the gate, racks in the godown, orders on the desk, a crate at the loading bay, a van at a shop and cash in front of the bank, with a list of what needs the owner now" width="92%" />

</div>

---

## Where everything is

| Address | What it is |
| :--- | :--- |
| [`/`](https://channelpro-frontend.onrender.com) | **The main page.** What ChannelPro does, who sees what, and the plans. |
| [`/demo`](https://channelpro-frontend.onrender.com/demo) | **The live demo.** The real app with a sample company, without a login. Every visitor gets a copy that nobody else sees. |
| [`/free-trial`](https://channelpro-frontend.onrender.com/free-trial) | **A new account.** Three short steps, no card. It ends with a recovery code, the way back in when the password is forgotten. |
| [`/login`](https://channelpro-frontend.onrender.com/login) | **The way back in.** For owners with email and password, for staff, shops and manufacturers with a PIN. |
| [`/app`](https://channelpro-frontend.onrender.com/app) | **A distributor's own account.** Godowns, products, shops, manufacturers, staff, and work with real data. |

The demo can be opened as anybody who works there: [delivery agent](https://channelpro-frontend.onrender.com/demo?as=delivery), [salesperson](https://channelpro-frontend.onrender.com/demo?as=sales), [collection agent](https://channelpro-frontend.onrender.com/demo?as=collection), [banking](https://channelpro-frontend.onrender.com/demo?as=banking), [godown labour](https://channelpro-frontend.onrender.com/demo?as=labour), [retail shop](https://channelpro-frontend.onrender.com/demo?as=retailer) or [manufacturer](https://channelpro-frontend.onrender.com/demo?as=manufacturer).

> [!NOTE]
> The free server sleeps when nobody uses it and needs up to a minute to wake. The main page and the demo open without it. Accounts, and the demo's forecast, risk, route and question pages, wait for it.

## The problem

A distributor stands between manufacturers and hundreds of small shops. Shops order by phone and chat and expect credit. Manufacturers want clean purchase orders. Goods leave the godown before anybody checks what a shop already owes, cash travels with the staff, and at the end of the month nobody knows the profit.

ChannelPro gives all of them one record. The owner, six kinds of staff, the shops and the manufacturers each log in and see exactly their part of it.

## What it does

**The yard.** The business as it is right now, in 3D ([try it](https://channelpro-frontend.onrender.com/demo/yard)). Trucks wait at the gate, the racks are as full as the stock, open orders lie on the desk, approved ones stand at the loading bay, and collected cash waits in front of the bank. It can be moved and zoomed like a map, and the work is done right in it: check in a truck, press the rubber stamp to approve, drag a crate onto a van, note a payment, take the cash to the bank. A new owner starts with an empty page and builds the yard step by step.

**Orders.** From a shop's own login, a salesperson, the phone or a WhatsApp message. Approval checks stock, credit limit and overdue bills, raises the bill and takes the goods out of stock.

**Godowns.** Several of them, each with a maximum capacity that no stock-in can break, transfers, and a history for every change.

**Deliveries.** Routes planned for each van, stops in order on the agent's phone, and payment collected at the door.

**Money, only for the owner.** Who owes what, cash still with the staff, deposits, expenses, and profit and loss. What staff may not see is never sent to their phones, and a test checks it.

**Team.** Logins with a phone number and PIN, attendance, tasks, and a day report that fills itself.

**The smart part.** All of it runs on the server without paid AI:

- Sales forecast for the next four weeks, with suggested purchase orders
- Unusual orders, large write-offs and shops likely to pay late
- Questions in English or Hinglish, answered from live data and the company's policies
- A tamper-evident history of every change, and an [MCP](https://modelcontextprotocol.io) endpoint for AI assistants

**Coming next.** Tally-style books, GST invoices, payment reminders, damage returns and near-expiry clearance can be tried in the demo. They will move to real accounts one by one.

## How it is built

```mermaid
flowchart LR
    subgraph Browser
        Home["/ main page"]
        Demo["/demo live demo"]
        App["/app own account"]
    end
    API["Express + TypeScript API"]
    DB[("PostgreSQL")]
    ML["Python AI service<br/>(optional, off by default)"]

    Demo -->|"only for the smart pages"| API
    App --> API
    API --> DB
    API -.-> ML
```

- **One set of rules.** `workspace.engine.ts` decides everything: who may do what, and what follows from it. It has no input or output of its own, so the server runs it for real accounts and the browser runs the same file for the demo. CI fails if the two copies differ.
- **The demo is a list of steps.** A visit is a start time and what the visitor did. It is replayed in the browser, survives a reload and works in two tabs. The server can replay it too, so nothing of the demo is stored in the database.
- **Exactly once.** Versioned saves, idempotency keys, a transactional outbox and verified webhooks: a repeated tap, two servers at once or a lost connection never book anything twice.
- **Hard to bring down.** A crash test cuts the database, floods the server and feeds it bad input on every push.
- **Machine learning without libraries.** Forecasts, anomaly detection, late-payment risk and vehicle routing are written in TypeScript and measured against simple baselines.
- **No waiting for a server that is far away.** What the owner does is on the screen at once, worked out by the same rules in the browser. The server's answer takes its place; if it says no, the change is taken back.
- **3D without libraries.** The yard, the road on the homepage and the pictures beside the login are drawn on a canvas. Everything in the yard is a real button, so a keyboard and a screen reader reach it too. The homepage downloads 95 KB.

The reasons, the algorithms and the measured results are in **[docs/engineering.md](docs/engineering.md)**.

### The database

Every distributor's data is separate, and every table has row security switched on.

| Table | Holds |
| :--- | :--- |
| `ws_tenants` | One row for each distributor: company, plan, version number |
| `ws_accounts` | Logins of owners, staff, shops and manufacturers. Passwords, PINs and recovery codes only as hashes |
| `ws_records` | Orders, products, stock, bills, payments and everything else, as JSON for each collection |
| `ws_audit` | Who changed what. Each entry carries the hash of the one before, and edits are refused |
| `ws_outbox`, `ws_inbox` | Messages to send, and webhooks already handled |
| `ws_idempotency` | Answers to repeat when the same request comes again |
| `ws_integrations` | Connected Razorpay and WhatsApp accounts, encrypted |

`backend/migrations/` also creates the tables of the first version. They go when its last five tools have moved.

## Run it on your computer

You need Node.js 20. A database is optional: without one, the server keeps the accounts you make in files on your computer, in `backend/.data`.

```bash
git clone https://github.com/adarshhhgupta/channelpro.git
cd channelpro

cd backend && npm install && npm run dev      # http://localhost:5000
cd frontend && npm install && npm run dev     # http://localhost:3000, in a second terminal
```

To use the accounts of the live website on your own computer, run `npm run live` in `frontend` instead. It needs no backend, and what you do there is real.

To use a real database, copy [`backend/.env.example`](backend/.env.example) to `backend/.env` and set `DATABASE_URL`. The server creates its tables when it starts. The other settings are explained in the same file.

Or everything at once, with PostgreSQL and the AI service: `docker compose up --build`

### Tests

```bash
cd backend && npm test            # with DATABASE_URL set, also against a real PostgreSQL
cd backend && npm run test:crash  # attacks the compiled server
cd frontend && npm test           # YARD_SEEDS=1000 plays more random days through the yard
cd ml_service && python -m pytest
```

## Deployment

A push to `main` runs every check in [GitHub Actions](.github/workflows/ci.yml). Only when all of them pass are the services deployed to Render ([`render.yaml`](render.yaml)), and the live site is checked afterwards.

| Part | Where |
| :--- | :--- |
| Frontend | Render static site |
| API and AI service | Render web services, free plan |
| Database | Supabase PostgreSQL |
| Backups | Nightly, encrypted, and restored once as a test ([how to switch it on](docs/engineering.md#backups)) |

## Tech stack

| Layer | Technology |
| :--- | :--- |
| Frontend | React 18, TypeScript, Vite, Tailwind CSS, Canvas 2D |
| Backend | Node.js, Express, TypeScript, bcrypt, JWT, pino |
| Database | PostgreSQL 16 |
| AI service | Python, FastAPI, Anthropic SDK |
| Mobile | Capacitor project for Android in [`frontend/android`](frontend/android) |

<details>
<summary><b>API</b></summary>

<br />

Except where noted, requests need `Authorization: Bearer <token>` from one of the logins. Money is in paise.

| Method | Endpoint | What it does |
| :--- | :--- | :--- |
| `GET` | `/api/health` | Is it up (public) |
| `POST` | `/api/ws/signup` | Creates a distributor with a 14-day trial, and the owner's login (public) |
| `POST` | `/api/ws/login` | Owner login with email and password (public) |
| `POST` | `/api/ws/pin-login` | Staff, shop or manufacturer login with workspace code, phone and PIN (public) |
| `POST` | `/api/ws/reset` | A new password for an owner who has the recovery code (public) |
| `POST` | `/api/ws/my-login` | The owner changes email, password or recovery code, or logs out all other devices |
| `POST` | `/api/ws/demo` | Replays a visit to the demo and gives a login for it (public) |
| `GET` | `/api/ws/state` | Everything this login may see. Answers 304 when nothing changed |
| `POST` | `/api/ws/actions/:name` | Does something: `createOrder`, `approveOrder`, `recordPayment`, `stockIn`, … |
| `GET` | `/api/ws/insights/forecast`, `/api/ws/insights/risk` | Forecast with suggested orders, and risk alerts |
| `POST` | `/api/ws/routes/plan` | Plans the day's deliveries |
| `POST` | `/api/ws/ask` | Answers a question |
| `POST` | `/api/ws/messages/parse` | Turns a WhatsApp message into an order |
| `GET` | `/api/ws/audit`, `/api/ws/audit/verify` | History of changes, and whether anybody tampered with it |
| `GET` `PUT` `DELETE` | `/api/ws/integrations` | Connects Razorpay and WhatsApp |
| `POST` | `/api/ws/payments/link` | Payment link for a bill |
| `POST` | `/api/webhooks/razorpay/:tenantId`, `/api/webhooks/whatsapp/:tenantId` | Incoming events, checked by their signature |
| `POST` | `/mcp` | Tools for AI assistants |

The routes of the first version (`/api/orders`, `/api/books`, `/api/returns` and others) still answer, but no page uses them any more.

</details>

## What is next

- [ ] Move the five tools from the demo into real accounts: books, GST invoices, reminders, returns and clearance
- [ ] Then remove the server code and the tables of the first version
- [ ] Collect plan fees when a trial ends
- [ ] E-invoices and e-way bills through the GST portal
- [ ] Notifications on the phone and through WhatsApp

## License and author

Created by **Adarsh Kumar Gupta**. [MIT License](LICENSE).
