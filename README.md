<div align="center">

# ChannelPro

**Distributor-centric supply chain, warehouse, and billing platform for B2B FMCG and pharma distribution.**

Payment-gated dispatch · Canonical stock ledger · Scarce stock allocation · RMA credit batching · GST PDF invoices · FastAPI ML microservice

[Live Demo](https://channelpro-frontend.onrender.com) · [channelpro.is-a.dev](https://channelpro.is-a.dev) · [API Health](https://channelpro-backend.onrender.com/api/health) · [Report Bug](https://github.com/adarshhhgupta/channelpro/issues)

[![CI](https://github.com/adarshhhgupta/channelpro/actions/workflows/ci.yml/badge.svg)](https://github.com/adarshhhgupta/channelpro/actions/workflows/ci.yml)
[![Live Demo](https://img.shields.io/badge/demo-channelpro.is--a.dev-2F7D5B?style=flat-square)](https://channelpro.is-a.dev)
[![React](https://img.shields.io/badge/React-18.2-61DAFB?style=flat-square&logo=react&logoColor=black)](https://react.dev/)
[![Node.js](https://img.shields.io/badge/Node.js-Express%204%20%2B%20TS-339933?style=flat-square&logo=nodedotjs&logoColor=white)](https://expressjs.com/)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16%20%2B%20pgvector-4169E1?style=flat-square&logo=postgresql&logoColor=white)](https://www.postgresql.org/)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg?style=flat-square)](LICENSE)

<br />

**Live Deployed App:** https://channelpro-frontend.onrender.com

<img src="docs/screenshots/dashboard.png" alt="ChannelPro Distributor Dashboard" width="90%" />

</div>

---


> **How it is built:** crash safety, exactly-once payments, the forecasting and routing algorithms, and their measured results are in [docs/engineering.md](docs/engineering.md).

## The problem

In regional B2B distribution (`Manufacturer -> Distributor -> Retailer`), the distributor is squeezed from both sides: retailers send fragmented orders over calls and chats while expecting credit, and manufacturers require clean purchase orders, discrepancy proof, and batched returns before issuing credit notes. Without a single operational ledger, stock leaves the warehouse before payment terms are checked and damaged returns sit unreconciled.

ChannelPro models all four roles (`Distributor`, `Retailer`, `Warehouse Staff`, and `Manufacturer`) in one full-stack platform with payment-gated dispatch, signed stock movements, RMA batching, and GST invoice export.

---

## Try the demo

- **Web app:** [channelpro.is-a.dev](https://channelpro.is-a.dev) (hosted on Render; mirror at [channelpro-frontend.onrender.com](https://channelpro-frontend.onrender.com))
- **Backend API health:** [channelpro-backend.onrender.com/api/health](https://channelpro-backend.onrender.com/api/health)

> [!NOTE]
> The free Render backend sleeps when idle, so the first API request after inactivity can take about 30–60 seconds to wake up. The interactive frontend demo runs immediately in the browser.

### Demo access & seeded credentials

The frontend uses a **role switcher** in the top navigation bar backed by `POST /api/auth/demo-login` when connected to Postgres (with automatic fallback to local demo data when offline or in memory mode). From the landing page, use `LAUNCH_PLATFORM ->`, `DISTRIBUTOR_VIEW ->`, `RETAILER_VIEW`, or `ENTER_LIVE_PLATFORM ->`, then switch between the 4 roles (`Distributor`, `Retailer`, `Warehouse`, `Manufacturer`) in the top bar.

Seeded **DEMO-ONLY** accounts for `POST /api/auth/login` (never reuse these passwords elsewhere):

| Role | Demo Email | Demo Password | Scope |
| :--- | :--- | :--- | :--- |
| **Distributor** (`distributor`) | `distributor@channelpro.demo` | `DemoDist!2026` | Full dashboard, order gate, exception approvals, billing & P&L |
| **Retailer** (`retailer`) | `retailer@channelpro.demo` | `DemoRetail!2026` | Scoped to `ret_01` (`Sri Krishna Stores`) orders and returns |
| **Warehouse** (`warehouse_staff`) | `warehouse@channelpro.demo` | `DemoWh!2026` | Goods receipt confirmation, stock ledger, return verification & batching |
| **Manufacturer** (`manufacturer`) | `manufacturer@channelpro.demo` | `DemoMfg!2026` | Incoming distributor PO status updates and RMA credit notes |

When simulating orders in **Distributor -> Orders**, the 5 seeded retailers exercise different payment-gate branches (payment modes shown as `DistributorContext.tsx` / `database/seed.sql`):

| Seeded Retailer | Payment Mode | Gate Behaviour |
| :--- | :--- | :--- |
| `Sri Krishna Stores` | `credit` / `credit-limit` | Cleared when `outstanding + order <= creditLimit` (₹80k UI / ₹50k SQL); generates invoice |
| `New Milan Traders` | `prepaid` / `prepaid-only` | Held at `Payment Check` until the generated invoice is marked paid |
| `Raghav Agencies` | `credit` / `credit-limit` | Triggers `blocked` (`Over credit limit`) when exceeding limit (₹50k UI / ₹30k SQL); supports Exception Override |
| `Venkatesh Enterprises` | `credit` / `credit-limit` | High-limit platinum/tier account (₹120k UI / ₹100k SQL) for standard credit orders |
| `Annapurna Bazaar` | `cod` / `cash-on-delivery` | Cleared immediately for delivery assignment |

---

## Features

- **Payment-gated order flow & exception overrides** — Evaluates every order through a 3-node state machine (`Placed -> Payment Check -> Approved`) against `prepaid`, `credit`, and `cod` rules, with a reason-logged manager override workflow (`OrdersView`, `ExceptionsView`, `backend/src/controllers/orders.controller.ts`).

  ![Payment-Gated Order Flow](docs/screenshots/orders-payment-gate.png)

- **Canonical stock movement ledger & goods receipt** — Records signed `IN` and `OUT` movements with running balances for order dispatches, manual adjustments, and inbound manufacturer PO receipts (with ordered-vs-received discrepancy flagging in the backend controller).

  ![Warehouse Stock Movement Ledger](docs/screenshots/stock-ledger.png)

- **RMA damaged-goods returns & credit batching** — Logs retailer damage claims, verifies them in the warehouse, groups verified items into per-manufacturer return batches, ships batches, and issues manufacturer credit notes (`ReturnsDamageView`, `ManufacturerView`, `GET /api/returns`).

  ![RMA Returns and Manufacturer Batching](docs/screenshots/returns-rma.png)

- **GST tax invoice preview & PDF download** — Automatically generates invoices on order placement/clearance, computes CGST (2.5%) and SGST (2.5%), supports print view, and exports A4 PDFs client-side via `jsPDF` and `html2canvas` (`BillingView`, `InvoiceModal`).

  ![Tax Invoice Preview and PDF Export](docs/screenshots/invoice-pdf.png)

- **Scarce stock allocation engine** — Allocates limited SKU inventory across pending orders using `priority-weighted` (retailer tier + order age) or `pro-rata` fair-share calculation (`backend/src/engines/allocation.engine.ts`, `WarehouseView`).
- **Demand forecasting with backtest** — Holt's linear exponential smoothing on weekly order demand per SKU, a 4-week forecast, and a MAPE backtest on the last 4 weeks, drawn as an actual-vs-predicted chart (`ForecastView`, `GET /api/insights/forecast`). SKUs with fewer than 4 weeks of real orders use a seeded demo history and are labelled `DEMO HISTORY`.
- **Auto-reorder drafts** — When on-hand + on-order stock falls to the reorder point, ChannelPro drafts a purchase order sized to forecast lead-time demand + one weekly review cycle + safety stock, rounded to case size. Drafts are idempotent, hidden from manufacturers, and go out only when the distributor approves them (`ReorderView`, `POST /api/insights/reorder/drafts`, `POST /api/purchase-orders/:id/approve`).
- **Aging & near-expiry clearance** — Batch age (from `discount_rules`) and days to expiry set an automatic discount; the larger rule wins. Clearance orders are priced batch by batch in FEFO order, so only units drawn from discounted batches get the discount (`ClearanceView`, `GET /api/insights/clearance`, `applyClearance` on `POST /api/orders`).
- **Receivables ageing & payment reminders** — Open invoices bucketed into not due / 1–30 / 31–60 / 61–90 / 90+ days, per-retailer exposure, reminder messages that escalate gentle → firm → final, and NPCI-format `upi://pay` links. Sends are simulated and logged; the UPI payee is a placeholder until `UPI_PAYEE_VPA` is set (`ReceivablesView`, `GET /api/finance/receivables`).
- **WhatsApp-style order intake** — Paste a chat message in English, Hindi or Hinglish ("Bhai 20 cinthol soap, 2 dozen hit 400ml aur 50 ORS bhejo") and it becomes a draft order: number words, "dozen", `x15`, filler words and pack sizes (`400ml` is not a quantity) are handled, and typos are fuzzy-matched. Unknown items are flagged for review instead of guessed (`WhatsAppOrderView`, `POST /api/orders/parse-message`).
- **Shared insights engine** — All of the above is pure TypeScript in `backend/src/engines/insights.engine.ts`, mirrored at `frontend/src/lib/insights.engine.ts` so the UI works offline in demo mode; a test fails if the two copies drift.
- **Workspaces for subscribing distributors (v1.3)** — A distributor signs up from the landing page (14-day free trial, Starter / Growth / Enterprise plans with limits on godowns, staff, shops and products) and gets their own isolated workspace (`frontend/src/workspace/`, `backend/src/engines/workspace.engine.ts`, `/api/ws/*`):
  - **Owner console** — setup checklist, overview dashboard (sales, collections, cash still with staff, who owes what, profit this month, godown space, team today, alerts, activity), orders (approve with credit and overdue checks, assign delivery, cancel), products and godowns with **maximum capacity** enforced on every stock-in, retail shops with credit terms and bills, manufacturers and purchase orders, team and attendance, tasks, money and profit, day reports, settings and plan.
  - **Staff logins (phone + 6-digit PIN)** by category: godown labour, delivery agent, salesperson, collection agent, banking, supervisor. Each gets a phone-first app: check in/out, today's tasks with notifications, their job screen (deliveries, collections, booking orders, bank deposits, stock in and goods arriving), and an **end-of-day report** that fills itself from the day's tasks, deliveries, collections and outstanding bills.
  - **Retailer portal** — order from the catalogue, track delivery, see bills and payments. **Manufacturer portal** — accept and dispatch purchase orders, see stock of their products.
  - **Money is owner-only** — staff views never contain selling prices, costs or profit (a test checks this); delivery and collection staff see only the amount a shop has to pay.
  - Separate data per distributor: every query is scoped by the tenant in the signed-in token; workspace tokens are rejected by the older demo API and vice versa; turning off a login stops its existing session at once. Postgres holds logins in `ws_accounts` and the rest in `ws_records` (JSON per tenant and collection), with a per-workspace advisory lock around each change.
  - A public **demo workspace** (code `DEMO-2026`) is created on start-up so visitors can log in as any role from the login screen. Set `WS_DEMO=false` to turn it off.
- **Books: Tally-style accounting (v1.2)** — Ideas taken from Tally Prime and fitted to a distributor's workflow (`frontend/src/components/books/`, `backend/src/engines/accounts.engine.ts`, `/api/books/*`):
  - **Double-entry vouchers** — receipt, payment, journal, credit note, debit note and stock journal, each with balanced debit/credit lines. Sales and purchase vouchers are derived from invoices and verified goods receipts, so nothing is entered twice. A Postgres constraint trigger rejects any voucher whose lines do not balance.
  - **Day Book, ledgers and trial balance** grouped like Tally (Sundry Debtors, Duties & Taxes, Bank Accounts…), with drill-down from any figure to the voucher behind it. Dashboard tiles drill down too.
  - **Bill-wise settlement** — receipts and credit notes are allocated to specific invoices (oldest first by default); the rest stays on account and can be adjusted later. A fully settled invoice is marked paid.
  - **GST** — HSN and rate per item, CGST/SGST or IGST from the party's GSTIN or state, GSTR-1 (B2B, B2C small, credit notes, HSN summary), a GSTR-3B summary with input tax credit, e-way bill flags for invoices of ₹50,000 or more, CSV export, and GSTIN check-digit validation.
  - **Credit control** — credit limit plus credit days per party. A party with bills past its credit days (or bad debts) is warned, or blocked if "block when overdue" is on; a blocked party's new orders are held for exception approval instead of being approved.
  - **Units, godowns and stock journals** — alternate units (1 Carton = 24 Packs) on orders, notes and stock screens; stock by godown with transfers; damage write-offs that take stock out FEFO and post Loss by Damage.
  - **Cost centres** — profit by salesman or route from tagged orders, minus expenses charged to each centre.
  - **Bank reconciliation** — paste or upload a bank statement CSV; money-in lines are matched to parties and bills by invoice number, party name and amount, and confirmed lines become receipts with their bank reference (never posted twice).
  - **Import and export** — import items and parties from CSV (Tally or Excel exports), export the day book as CSV and vouchers as Tally XML.
  - **Audit trail and period lock** — every change is logged in an append-only audit table; vouchers are cancelled, never deleted; a locked period refuses new or cancelled entries dated inside it.
  - **Keyboard-first entry** — F6 receipt, F5 payment, F7 journal, Ctrl+F8 credit note, Ctrl+F9 debit note, Alt+F7 stock journal, Ctrl+Enter to save.
  - Works offline in demo mode: the engine is mirrored at `frontend/src/lib/accounts.engine.ts` and runs in the browser on sample data.
- **Multi-role portals & Android wrapper** — Dedicated views for Distributor, Retailer (`RetailerCatalogView`, `RetailerOrdersView`), Warehouse Staff (`StaffTasksView`), and Manufacturer (`ManufacturerView`), packaged with Capacitor 8 (`frontend/android`).
- **Python FastAPI ML microservice (`ml_service/`)** — Exposes endpoints for single exponential-smoothing (`alpha = 0.3`) demand forecasting with ROP/safety stock (`/forecast`), keyword-based complaint urgency and fault-origin classification (`/classify_complaint`), dispatch vs. order variance anomaly checks using a 15% threshold (`/detect_anomalies`), and grounded SOP Q&A over 4 in-memory SOP chunks (`/assistant/ask`, called by `RagAssistantDrawer` with a local fallback).

> [!IMPORTANT]
> **Persistence & fallback behaviour:** When `DATABASE_URL` is configured, the Express backend runs against PostgreSQL (`PgChannelProStore`) using parameterized queries, `SELECT ... FOR UPDATE` locks, FEFO `stock_batches` deductions, and bcrypt + JWT auth; when `DATABASE_URL` is unset, it falls back to `InMemoryChannelProStore`. In the React frontend (`DistributorContext.tsx`), `DashboardView`, `OrdersView`, `GoodsReceiptView`, `StockLedgerView` (ledger feed), `ReturnsDamageView`, `BillingView`, and `ExceptionsView` hydrate from and mutate the Postgres-backed API, showing a `"Waking the server (up to 60s)..."` indicator during Render cold starts and falling back to `"demo data"` local state when the backend is unreachable or in memory mode. `DeliveriesView` (dispatch/deliver), `ManufacturerView`, `ProfitLossView` and the new forecast, reorder, clearance, receivables and WhatsApp screens also use the API when live. `StaffTasksView` and `WarehouseView` remain local-state views.

---

## Architecture

### System overview

```mermaid
flowchart LR
    Client["React 18 + Vite Web App<br/>(Capacitor Android)"]
    Backend["Express 4 + TypeScript API<br/>(:5000 · PgStore / InMemoryStore)"]
    ML["Python FastAPI ML Service<br/>(:8000 · Forecast / NLP / RAG)"]
    DB[("Supabase PostgreSQL 16<br/>+ pgvector schema")]

    Client -->|"REST / JWT Auth"| Backend
    Client -->|"POST /assistant/ask"| ML
    Backend -->|"SQL Transactions (when DATABASE_URL set)"| DB
    ML -.->|"Planned vector & sales queries"| DB
```

### Database schema (21 tables in `database/schema.sql`)

#### Core ordering, procurement & inventory

```mermaid
erDiagram
    users {
        varchar id PK
        varchar name
        varchar email
        varchar password_hash
        varchar role
    }
    manufacturers {
        varchar id PK
        varchar name
        varchar contact_email
        int lead_time_days
    }
    retailers {
        varchar id PK
        varchar name
        varchar payment_mode
        numeric credit_limit
        numeric outstanding_balance
        varchar tier
    }
    products {
        varchar sku PK
        varchar name
        varchar category
        varchar manufacturer_id FK
        numeric unit_price
        numeric cost_price
        int reorder_point
        int safety_stock
    }
    stock_batches {
        varchar id PK
        varchar sku FK
        int quantity
        date received_date
        date expiry_date
    }
    stock_movements {
        varchar id PK
        varchar sku FK
        varchar type
        int delta
        int balance_after
        varchar reference_type
        varchar reference_id
    }
    purchase_orders {
        varchar id PK
        varchar manufacturer_id FK
        varchar sku FK
        int ordered_qty
        varchar status
        boolean auto_generated
    }
    goods_receipts {
        varchar id PK
        varchar po_id FK
        varchar sku FK
        int ordered_qty
        int received_qty
        int discrepancy
        varchar status
    }
    orders {
        varchar id PK
        varchar retailer_id FK
        varchar status
        varchar payment_mode
        numeric total_amount
        varchar hold_reason
    }
    order_items {
        varchar id PK
        varchar order_id FK
        varchar sku FK
        int requested_qty
        int allocated_qty
        numeric subtotal
    }

    manufacturers ||--o{ products : supplies
    manufacturers ||--o{ purchase_orders : receives
    retailers ||--o{ orders : places
    products ||--o{ stock_batches : stored_in
    products ||--o{ stock_movements : tracked_in
    products ||--o{ purchase_orders : ordered_in
    products ||--o{ goods_receipts : verified_in
    products ||--o{ order_items : line_of
    purchase_orders ||--o{ goods_receipts : reconciled_by
    orders ||--o{ order_items : contains
```

#### Billing, exceptions, returns & intelligence

```mermaid
erDiagram
    retailers {
        varchar id PK
        varchar name
    }
    manufacturers {
        varchar id PK
        varchar name
    }
    products {
        varchar sku PK
        varchar name
    }
    orders {
        varchar id PK
        varchar retailer_id FK
    }
    invoices {
        varchar id PK
        varchar order_id FK
        varchar retailer_id FK
        numeric amount
        varchar status
        date due_date
    }
    payments {
        varchar id PK
        varchar invoice_id FK
        varchar retailer_id FK
        numeric amount
        varchar payment_method
    }
    credit_ledger {
        varchar retailer_id PK
        numeric credit_limit
        numeric outstanding_balance
        numeric available_credit
    }
    exceptions {
        varchar id PK
        varchar order_id FK
        varchar retailer_id FK
        text reason
        numeric amount
        varchar status
    }
    return_requests {
        varchar id PK
        varchar retailer_id FK
        varchar sku FK
        int quantity
        varchar status
        text evidence_photo_url
    }
    return_batches {
        varchar id PK
        varchar manufacturer_id FK
        int item_count
        numeric total_value
        varchar status
    }
    credit_notes {
        varchar id PK
        varchar batch_id FK
        varchar manufacturer_id FK
        numeric amount
        varchar status
    }
    complaints {
        varchar id PK
        varchar retailer_id FK
        text text
        varchar urgency_label
        varchar fault_origin_label
    }
    discount_rules {
        varchar id PK
        int min_age_days
        int max_age_days
        numeric discount_percent
    }
    coupons {
        varchar code PK
        varchar sku FK
        numeric discount_percent
        int min_order_qty
        boolean is_active
    }
    document_chunks {
        varchar id PK
        varchar source_doc
        varchar section_title
        varchar manufacturer_id FK
        vector embedding
    }

    retailers ||--o{ invoices : billed_to
    retailers ||--o{ payments : submits
    retailers ||--|| credit_ledger : has
    retailers ||--o{ exceptions : requests
    retailers ||--o{ return_requests : files
    retailers ||--o{ complaints : logs
    orders ||--o{ invoices : generates
    orders ||--o{ exceptions : triggers
    invoices ||--o{ payments : paid_by
    products ||--o{ return_requests : claimed_for
    products ||--o{ coupons : discounted_by
    manufacturers ||--o{ return_batches : handles
    manufacturers ||--o{ credit_notes : issues
    manufacturers ||--o{ document_chunks : documents
    return_batches ||--o{ credit_notes : settles
```

---

## Quickstart

### Option 1: Docker Compose (3 commands)

```bash
git clone https://github.com/adarshhhgupta/channelpro.git
cd channelpro
docker compose up --build -d
```

Ports exposed in [`docker-compose.yml`](docker-compose.yml):
- **Frontend:** `http://localhost:3000` (multi-stage Node build served via Nginx with SPA fallback)
- **Backend API:** `http://localhost:5000` (`/api/health`)
- **ML Service:** `http://localhost:8000` (`/health`)
- **PostgreSQL (`pgvector/pgvector:pg16`):** `localhost:5432` (auto-loads [`database/schema.sql`](database/schema.sql) and [`database/seed.sql`](database/seed.sql))

### Option 2: Manual dev mode

Configure environment variables from the `.env.example` templates first:
- [`backend/.env.example`](backend/.env.example) -> `backend/.env`
- [`frontend/.env.example`](frontend/.env.example) -> `frontend/.env`
- [`ml_service/.env.example`](ml_service/.env.example) -> `ml_service/.env`

**1. Backend API (`backend/`):**
```bash
cd backend
npm install
npm run db:migrate   # applies backend/migrations/ when DATABASE_URL is set
npm run db:seed      # seeds demo data (pass -- --reset to truncate and reseed)
npm run dev
```

Run backend tests (`vitest` + `supertest`; runs memory tests by default and full Postgres integration tests when `DATABASE_URL` is set):
```bash
npm test
```

**Environment variables:**
- `DATABASE_URL`: PostgreSQL connection string (`backend/.env`); leave unset to use `InMemoryChannelProStore`.
- `JWT_SECRET`: Signing key for 24h JWT tokens (`backend/.env`, required in production).
- `PORT`: Backend HTTP port (default `5000`).
- `VITE_API_URL`: Backend base URL for the frontend (`frontend/.env`, default `http://localhost:5000`).

**2. Frontend (`frontend/`):**
```bash
cd frontend
npm install
npm run dev
```

**3. ML Service (`ml_service/`):**
```bash
cd ml_service
pip install -r requirements.txt
uvicorn main:app --reload --port 8000
```

---

## Tech stack

| Layer | Technology | Details |
| :--- | :--- | :--- |
| **Frontend** | React 18.2, Vite 4.4, TypeScript 5.0, Tailwind CSS 3.3 | Operations Ledger UI, `lucide-react`, `jsPDF` + `html2canvas` PDF export |
| **Mobile** | Capacitor 8.5 | Android project configuration in [`frontend/android`](frontend/android) |
| **Backend API** | Node.js, Express 4.18, TypeScript 5.1 | REST API with `cors`, `dotenv`, `jsonwebtoken` |
| **ML Service** | Python 3.10, FastAPI, Uvicorn, Pydantic, NumPy, scikit-learn | Demand forecast, complaint classifier, anomaly check, SOP assistant |
| **Database** | PostgreSQL 16 + `pgvector` | 21-table schema (`database/schema.sql`) and seed data (`database/seed.sql`) |
| **Hosting** | Render + Supabase + is-a.dev | Render static site & web service (`render.yaml`), Supabase Postgres |

---

<details>
<summary>API reference (verified routes from backend/src/server.ts and ml_service/main.py)</summary>

### Backend API (`http://localhost:5000`)

All `/api/*` routes below except `/api/health`, `/api/auth/login`, and `/api/auth/demo-login` require `Authorization: Bearer <token>` and enforce role guards.

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/` | API online status banner (`store`: `memory` or `postgres`) |
| `GET` | `/api/health` | Health check (`SELECT 1` probe in `postgres` mode) |
| `POST` | `/api/auth/login` | Verifies email + bcrypt password against `users` and issues a 24h JWT |
| `POST` | `/api/auth/demo-login` | Issues a 24h JWT for seeded `is_demo = TRUE` accounts by `role` |
| `GET` | `/api/orders` | List orders (`retailer` role automatically scoped to own `retailerId`) |
| `POST` | `/api/orders` | Transactional order placement, payment gate, invoice creation, and FEFO stock deduction |
| `GET` | `/api/exceptions` | List credit/payment exception override requests |
| `POST` | `/api/exceptions/request` | Submit exception override request (`reason` min 10 chars) |
| `POST` | `/api/exceptions/approve` | (`distributor` only) Approve exception, release order, update credit, deduct stock FEFO |
| `POST` | `/api/exceptions/decline` | (`distributor` only) Decline pending exception request |
| `GET` | `/api/products` | List products with aggregated `stock_batches` balances |
| `GET` | `/api/stock-ledger` | List `IN`/`OUT` stock movements (optional `sku` query) and 30-day totals |
| `GET` | `/api/goods-receipts` | List inbound manufacturer goods receipts |
| `POST` | `/api/goods-receipts/confirm` | (`warehouse_staff` / `distributor`) Confirm receipt, compute discrepancy, add batch + `IN` movement |
| `GET` | `/api/allocation-queue` | Simulate scarce stock allocation (`sku`, `strategy=priority-weighted\|pro-rata`) |
| `GET` | `/api/returns` | List retailer damaged-goods return requests |
| `POST` | `/api/returns` | Log a new damaged-goods return request |
| `POST` | `/api/returns/:id/verify` | (`warehouse_staff` / `distributor`) Mark a return request as verified |
| `GET` | `/api/returns/batches` | List manufacturer return batches and credit notes |
| `POST` | `/api/returns/batch` | (`warehouse_staff` / `distributor`) Group verified returns for a manufacturer into a batch |
| `POST` | `/api/returns/batches/:id/ship` | (`warehouse_staff` / `distributor`) Mark a return batch as shipped |
| `POST` | `/api/returns/batches/:id/credit-note` | (`manufacturer` / `distributor`) Issue a credit note and reconcile batch |
| `GET` | `/api/finance/billing` | (`distributor` only) Retrieve retailer credit ledger and invoices |
| `POST` | `/api/finance/invoices/:id/pay` | Mark invoice paid, record payment, release prepaid order or reduce credit balance |
| `GET` | `/api/finance/pnl` | (`distributor` only) Compute revenue, COGS, margin, and bad-debt P&L summary |
| `GET` | `/api/manufacturer/pos` | List manufacturer purchase orders |
| `POST` | `/api/manufacturer/update-status` | Update manufacturer PO status (manufacturers: only sent POs addressed to them) |
| `POST` | `/api/orders/parse-message` | (`distributor` / `retailer`) Parse a WhatsApp-style message into order lines |
| `POST` | `/api/orders/:id/dispatch` | (`distributor` / `warehouse_staff`) Mark an approved order dispatched |
| `POST` | `/api/orders/:id/deliver` | (`distributor` / `warehouse_staff`) Mark a dispatched order delivered |
| `GET` | `/api/insights/forecast` | (`distributor` / `warehouse_staff`) Per-SKU Holt forecast with backtest MAPE (optional `sku`) |
| `GET` | `/api/insights/reorder` | (`distributor` / `warehouse_staff`) Reorder plan per SKU and open drafts |
| `POST` | `/api/insights/reorder/drafts` | (`distributor`) Create drafted, auto-generated POs for SKUs that need them (idempotent) |
| `POST` | `/api/purchase-orders/:id/approve` | (`distributor`) Approve a draft PO and send it to the manufacturer |
| `GET` | `/api/insights/clearance` | Clearance offers and per-batch age/expiry discounts |
| `GET` | `/api/finance/receivables` | (`distributor`) Receivables ageing, reminder previews and UPI links |
| `POST` | `/api/finance/receivables/:invoiceId/remind` | (`distributor`) Log a simulated WhatsApp reminder |
| `GET` | `/api/finance/reminders` | (`distributor`) Reminder log (kept in memory, resets on restart) |
| `GET` | `/api/ws/info` | Public: plans, staff categories and demo workspace logins |
| `POST` | `/api/ws/signup` | Create a distributor workspace (14-day trial) and its owner login |
| `POST` | `/api/ws/login` | Owner login (email + password) |
| `POST` | `/api/ws/pin-login` | Staff, retailer or manufacturer login (workspace code + phone + PIN) |
| `GET` | `/api/ws/state` | Everything the signed-in person may see, shaped for their role |
| `POST` | `/api/ws/actions/:name` | Workspace actions (orders, stock, payments, tasks, attendance, reports…); returns the result and a fresh view |
| `GET` | `/api/books/reports/:name` | Books reports (money in paise): `overview`, `dayBook`, `voucher`, `trialBalance`, `ledger`, `billwise`, `creditControl`, `creditCheck`, `gst`, `stock`, `costCentres`, `masters`, `audit`, `tallyXml`, `dayBookCsv`. Distributor only, except `stock` and `masters` (also warehouse staff) |
| `POST` | `/api/books/reports/bankMatch` | (`distributor`) Match a bank statement CSV (`{ csv }`) to parties and open bills |
| `POST` | `/api/books/commands/:name` | Books commands: `receipt`, `adjustAdvance`, `payment`, `creditNote`, `debitNote`, `journal`, `stockTransfer`, `stockWriteOff`, `cancel`, `periodLock`, `company`, `party`, `item`, `godown`, `costCentre`, `tagOrder`, `importItems`, `importParties` (`dryRun` to preview), `bankConfirm`. Warehouse staff may run `stockTransfer` and `stockWriteOff` |

### ML Microservice (`http://localhost:8000`)

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/health` | ML service health check |
| `POST` | `/forecast` | 30-day demand forecast, ROP, safety stock, and seasonality insight (`sku`, `retailer_id`, optional `historical_sales`) |
| `POST` | `/classify_complaint` | Keyword-based complaint urgency (`high_defect`/`routine`) and fault origin (`delivery_handling`/`manufacturing_defect`/`packaging_issue`) |
| `POST` | `/assistant/ask` | Grounded policy Q&A with source citations over SOP chunks (`question`, `role`) |
| `POST` | `/detect_anomalies` | Flags dispatch vs. order quantity variance exceeding 15% (`staff_id`, `order_qty`, `dispatched_qty`) |

</details>

<details>
<summary>Deployment (Render + Supabase + render.yaml)</summary>

ChannelPro uses [`render.yaml`](render.yaml) for Render deployments paired with a Supabase PostgreSQL + `pgvector` database (previously prototyped on Railway before moving to Render + Supabase):

| Service | Platform | Configuration |
| :--- | :--- | :--- |
| **Frontend** | Render Static Site (`channelpro-frontend`) | `rootDir: frontend`, `npm install && npm run build`, publishes `dist` with SPA rewrite `/* -> /index.html` |
| **Backend API** | Render Web Service (`channelpro-backend`) | `rootDir: backend`, `plan: free`, `npm install && npm run build`, `npm start` on `PORT=5000` with generated `JWT_SECRET` |
| **Database** | Supabase | PostgreSQL 16 with `pgvector` extension (`database/schema.sql`) |
| **Domain** | is-a.dev | Custom domain `channelpro.is-a.dev` |

</details>

---

## Roadmap

Planned work and partial integrations not yet wired end-to-end:

- [x] **Auto-reorder, clearance discounts, receivables ageing, WhatsApp-style ordering and Holt forecasting** (v1.1).
- [x] **Wire `ProfitLossView`, `ManufacturerView` and `DeliveriesView` to the API** (v1.1).
- [x] **Tally-style books: vouchers, bill-wise, GST returns, credit control, godowns, cost centres, bank reconciliation, audit trail and period lock** (v1.2).
- [x] **Subscriber workspaces: sign-up with free trial and plans, staff/retailer/manufacturer logins, attendance, tasks, day reports, owner-only money** (v1.3).
- [ ] **Subscription billing:** connect a payment gateway to collect plan fees when a trial ends (plans are chosen in Settings; no payment is taken yet).
- [ ] **Push and WhatsApp notifications** for staff tasks and shop updates (in-app notifications refresh every 25 seconds today).
- [ ] **E-invoicing (IRN) and e-way bill generation** through the GST portal APIs; the books only flag invoices that need them today.
- [ ] **Opening balances screen** for parties and stock (the demo uses an opening journal).
- [ ] **Wire `StaffTasksView` and `WarehouseView` to the API:** staff tasks need a table; the warehouse view should read `/api/allocation-queue`.
- [ ] **Real WhatsApp & UPI integrations:** swap the simulated reminder send for the WhatsApp Business Cloud API and confirm payments through a payment gateway webhook; persist the reminder log.
- [ ] **Live `pgvector` RAG search:** Generate 384-dim embeddings into `document_chunks.embedding` and query Supabase `pgvector` from `ml_service/rag_assistant.py` (currently uses keyword matching over 4 in-memory SOP chunks).
- [ ] **Seasonal forecasting & ML service integration:** Holt's linear method now runs in the backend; add Holt-Winters seasonality once there is a year of history, and connect `/classify_complaint` and `/detect_anomalies` to the frontend.
- [ ] **Coupon codes:** age/expiry discounts are automatic now; the `coupons` table (code-based offers) is still unused.
- [ ] **RMA photo evidence upload:** Add image upload and storage for `return_requests.evidence_photo_url`.
- [ ] **Real-time delivery tracking:** Extend manual `dispatched -> delivered` status toggles with live shipment tracking.

---

## License & author

Created by **Adarsh Kumar Gupta**. Licensed under the [MIT License](LICENSE).
