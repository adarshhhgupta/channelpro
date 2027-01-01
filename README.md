<div align="center">

<h1>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/logo/channelpro-dark.svg" />
    <img src="docs/logo/channelpro.svg" alt="ChannelPro" height="76" />
  </picture>
</h1>

**Runs a distributor's whole day: orders, godown, deliveries, collections and the team.**

For every distribution business in India

[Website](https://channelpro-ind.onrender.com) · [Live demo](https://channelpro-ind.onrender.com/demo) · [How it works](#how-an-order-moves) · [Architecture](#architecture) · [Machine learning](#machine-learning) · [CI/CD](#cicd-and-deployment)

[![CI](https://github.com/adarshhhgupta/channelpro/actions/workflows/ci.yml/badge.svg)](https://github.com/adarshhhgupta/channelpro/actions/workflows/ci.yml)
[![Live demo](https://img.shields.io/badge/demo-open_it-2F7D5B?style=flat-square)](https://channelpro-ind.onrender.com/demo)
[![React](https://img.shields.io/badge/React-18-61DAFB?style=flat-square&logo=react&logoColor=black)](https://react.dev/)
[![Node.js](https://img.shields.io/badge/Node.js-Express%20%2B%20TypeScript-339933?style=flat-square&logo=nodedotjs&logoColor=white)](https://expressjs.com/)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-4169E1?style=flat-square&logo=postgresql&logoColor=white)](https://www.postgresql.org/)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg?style=flat-square)](LICENSE)

<br />

<img src="docs/dashboard.png" alt="The owner's yard in 3D: a truck at the gate, racks in the godown, orders on the desk, a crate at the loading bay, a van at a shop and cash in front of the bank, with a list of what needs the owner now" width="92%" />

</div>

---

## Overview

A distributor stands between manufacturers and many small shops. Orders arrive by phone and chat, shops expect credit, goods leave the godown before anyone checks what a shop already owes, and cash travels with the staff.

**ChannelPro keeps all of it in one record.** The owner, six kinds of staff, retail shops and manufacturers each have their own login and see only their part.

> **Why I built it.** Coming from a business background, I have observed these operations closely since childhood. ChannelPro is my solution to the problems I saw in the daily workflow.

## A look inside

<table>
  <tr>
    <td width="50%"><img src="docs/images/yard.png" alt="3D yard view" /><br /><sub><b>3D yard.</b> Trucks, racks, orders and cash, as they are right now.</sub></td>
    <td width="50%"><img src="docs/images/orders.png" alt="Orders waiting for approval" /><br /><sub><b>Orders.</b> One press raises the bill and reduces stock.</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/images/forecast.png" alt="Forecast and reorder suggestions" /><br /><sub><b>Forecast.</b> What will sell, and what to reorder.</sub></td>
    <td width="50%"><img src="docs/images/money.png" alt="Profit and loss" /><br /><sub><b>Money and profit.</b> Visible only to the owner.</sub></td>
  </tr>
</table>

<sub>All screens show sample data.</sub>

### Try it as any role

No sign up needed: [Owner](https://channelpro-ind.onrender.com/demo) · [Delivery agent](https://channelpro-ind.onrender.com/demo?as=delivery) · [Salesperson](https://channelpro-ind.onrender.com/demo?as=sales) · [Collection agent](https://channelpro-ind.onrender.com/demo?as=collection) · [Banking](https://channelpro-ind.onrender.com/demo?as=banking) · [Godown labour](https://channelpro-ind.onrender.com/demo?as=labour) · [Retail shop](https://channelpro-ind.onrender.com/demo?as=retailer) · [Manufacturer](https://channelpro-ind.onrender.com/demo?as=manufacturer)

## How an order moves

```mermaid
flowchart LR
    A["Order placed<br/>shop, sales or WhatsApp"] --> B["Owner approves<br/>stock and credit checked"]
    B --> C["Bill raised<br/>stock reduced"]
    C --> D["Loaded and delivered"]
    D --> E["Money collected"]
    E --> F["Deposited in bank"]
```

## Features

| Area | What it does |
| :--- | :--- |
| **Orders** | From a shop login, a salesperson, the phone or a WhatsApp message |
| **Godowns** | Several godowns with capacity limits, transfers and a history of every change |
| **Deliveries** | A planned route for each van, and payment collected at the door |
| **Money** | Who owes what, cash with staff, deposits, expenses, profit and loss |
| **Team** | Phone and PIN logins, attendance, tasks and day reports |
| **Intelligence** | Forecasting, risk alerts and questions in English or Hinglish |

## Architecture

```mermaid
flowchart LR
    U["Owner, staff,<br/>shop, manufacturer"] --> W["React web app"]
    W --> API["Express API"]
    API --> DB[("PostgreSQL<br/>Supabase")]
    API --> ML["Machine learning<br/>(worker thread)"]
    API <--> R["Razorpay API"]
    API <--> WA["WhatsApp Business API"]
    API -.-> AI["Python AI service<br/>(optional)"]
```

| Layer | Technology | Why it is used |
| :--- | :--- | :--- |
| Frontend | React 18, TypeScript, Vite, Tailwind CSS | Many role screens share the same parts, and type checks catch money and stock mistakes early |
| 3D view | Canvas 2D | A 3D yard without a 3D library, so pages stay light |
| Backend | Node.js, Express, TypeScript | The same language as the frontend, so business rules are shared |
| Security | JWT, bcrypt, rate limits | Signed logins, and passwords and PINs stored only as hashes |
| Database | PostgreSQL 16 | Connected business records need to be reliable |
| Mobile | Capacitor | An Android project in [`frontend/android`](frontend/android) |

### Design decisions

- **One set of rules.** `workspace.engine.ts` decides who may do what and what follows. The server runs it for real accounts and the browser runs the same file for the demo. CI fails if the two copies differ.
- **Nothing is booked twice.** Versioned saves, idempotency keys, a transactional outbox and verified webhooks handle repeated taps and lost connections.
- **Fast on screen.** A change appears at once, and is taken back if the server refuses it.

## Machine learning

The models are written in TypeScript without ML libraries.

```mermaid
flowchart LR
    S["Past sales"] --> W["Weekly totals"] --> M["Six methods compete<br/>on earlier weeks"] --> F["4 week forecast"] --> O["Reorder suggestion"]
```

| Task | Method |
| :--- | :--- |
| Demand forecasting | Moving average, exponential smoothing, damped trend, TSB, boosted trees and a blend |
| Safety stock | Based on how wrong past forecasts were |
| Unusual orders | Isolation Forest |
| Late payment risk | Logistic regression |
| Question routing | Naive Bayes |
| Delivery routes | Clarke-Wright savings with local search |

The algorithms and measured results are in [docs/engineering.md](docs/engineering.md).

## Payments and WhatsApp

A business connects its own accounts. Keys are stored encrypted, and every incoming event is checked by its signature.

- **Razorpay:** a payment link is created for a bill, and the payment is confirmed back to the server.
- **WhatsApp:** a shop's message is read into an order and the shop gets a reply. Unclear items go for manual review.

## Database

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

## CI/CD and deployment

```mermaid
flowchart LR
    P["Push to main"] --> C["Type check<br/>and build"] --> T["Tests on a real<br/>PostgreSQL"] --> X["Crash and<br/>restore tests"] --> D{"All passed?"}
    D -->|Yes| R["Deploy the same<br/>commit to Render"] --> V["Check the live site"]
    D -->|No| N["Nothing is deployed"]
```

| Part | Where it runs |
| :--- | :--- |
| Frontend | Render static site |
| API and AI service | Render web services |
| Database | Supabase PostgreSQL |
| Pipeline | [GitHub Actions](.github/workflows/ci.yml) with private Render deploy hooks |
| Backups | Encrypted, restored once as a test ([how to switch it on](docs/engineering.md#backups)) |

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

## Contributing

Bug reports, ideas and pull requests are welcome. Start with [CONTRIBUTING.md](CONTRIBUTING.md), and report security problems as described in [SECURITY.md](SECURITY.md).

## Roadmap

- [ ] Move books, GST invoices, reminders, returns and clearance from the demo into real accounts
- [ ] Remove the server code and tables of the first version
- [ ] Collect plan fees when a trial ends
- [ ] E-invoices and e-way bills through the GST portal
- [ ] Phone and WhatsApp notifications

---

<div align="center">

Built by **Adarsh Kumar Gupta** · [GitHub](https://github.com/adarshhhgupta) · [MIT License](LICENSE)

If you try ChannelPro, share your feedback through [issues](https://github.com/adarshhhgupta/channelpro/issues).

</div>
