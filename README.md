# ChannelPro — Distributor-Centric Supply Chain, Warehouse & Billing Platform

A distributor-centric supply chain, warehouse, and billing intelligence platform connecting **Manufacturer → Distributor → Retailer → Warehouse Staff**.

## Architecture & Stack

- **Frontend**: React (Vite) + TypeScript + Tailwind CSS / Operations Ledger Design System
- **Backend API**: Node.js (Express/NestJS pattern) with JWT Auth, Payment-Gate State Machines, Audit Logs, Stock Movement Ledger, Goods Receipt, & Exceptions
- **ML Microservice**: Python FastAPI service with Demand Forecasting, NLP Complaint Classifier (Urgency & Fault-Origin), Anomaly Detection, and Grounded RAG Policy & Product Assistant (`pgvector` compatible)
- **Database**: PostgreSQL transactional database with `pgvector` extension, relational Foreign Keys, and pre-seeded Indian FMCG/Pharma demo dataset
- **Orchestration**: Docker Compose (`frontend`, `backend`, `ml_service`, `postgres`)

## Visual Design System (Operations Ledger)
- **Typography**: Space Grotesk (Headings), Inter (Body UI), IBM Plex Mono (Data, SKUs, Order IDs, Amounts, Status Tags)
- **Tokens**:
  - `--paper`: `#FAFAF7` (Graph paper grid overlay)
  - `--ink`: `#1C2624`
  - `--slate`: `#46637A` (Functional primary)
  - `--green`: `#2F7D5B` (Cleared / Sufficient / Paid)
  - `--amber`: `#B98026` (Held / Aging / Awaiting)
  - `--red`: `#B14A3D` (Blocked / Over Limit / Bad Debt)
  - `--panel`: `#FFFFFF`

## Key Features & Workflows
1. **Payment-Gated Dispatch**: 3-node stepper (`Placed → Payment Check → Approved`) enforcing prepaid, credit limit, and COD terms with a logged exception approval workflow.
2. **Stock Ledger & Movement**: Source of truth movement ledger (`IN`/`OUT`) recording receipt confirmations, order dispatches, signed deltas, and running stock balance.
3. **Goods Receipt**: Manufacturer PO verification with automatic discrepancy logging and direct ledger population.
4. **Warehouse Allocation**: Scarce stock allocation strategies (Priority-Weighted vs. Pro-Rata) with FIFO batch consumption.
5. **Aging-Stock Discount Engine**: Automatic coupon generation for inventory exceeding 30, 60, and 90 day thresholds.
6. **Damaged Goods RMA**: Batching return requests by manufacturer before shipping for credit note reconciliation.
7. **Demand Forecasting & Negotiation**: Per-retailer time-series forecasting feeding automated Reorder Point (ROP) safety stock and manufacturer negotiation leverage.
8. **Complaint Intelligence**: NLP classification tagging urgency (safety/defect vs routine) and fault origin (delivery vs manufacturing defect vs packaging).
9. **Grounded RAG Assistant**: Policy & Product AI assistant answering strictly from ingested SOPs and return policies with explicit document citations.
10. **Multi-Role Live Switcher**: Seamless live demo toggling between Distributor, Retailer, Warehouse Staff, and Manufacturer roles.

## Running Locally

### Option 1: Full Docker Compose
```bash
docker-compose up --build
```

### Option 2: Monorepo Development Mode
```bash
# Install frontend dependencies
cd frontend && npm install && npm run dev

# Backend API
cd backend && npm install && npm run dev

# ML Service
cd ml_service && pip install -r requirements.txt && uvicorn main:app --reload
```
