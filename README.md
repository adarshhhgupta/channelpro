# ChannelPro — Distributor-Centric Supply Chain, Warehouse & Billing Intelligence Platform

[![Deploy on Render](https://img.shields.io/badge/Deploy-Render-46E3B7?style=for-the-badge&logo=render&logoColor=white)](https://render.com)
[![Database](https://img.shields.io/badge/Database-Supabase%20PostgreSQL-3ECF8E?style=for-the-badge&logo=supabase&logoColor=white)](https://supabase.com)
[![Live Demo](https://img.shields.io/badge/Live%20Demo-channelpro.is--a.dev-brightgreen?style=for-the-badge)](https://channelpro-frontend.onrender.com)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.0-blue?style=for-the-badge&logo=typescript)](https://www.typescriptlang.org/)
[![React](https://img.shields.io/badge/React-18.2-61DAFB?style=for-the-badge&logo=react)](https://reactjs.org/)
[![Vite](https://img.shields.io/badge/Vite-4.4-646CFF?style=for-the-badge&logo=vite)](https://vitejs.dev/)
[![Node.js](https://img.shields.io/badge/Node.js-20.x-339933?style=for-the-badge&logo=nodedotjs)](https://nodejs.org/)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16%20%2B%20pgvector-4169E1?style=for-the-badge&logo=postgresql)](https://www.postgresql.org/)
[![Docker](https://img.shields.io/badge/Docker-Compose-2496ED?style=for-the-badge&logo=docker)](https://www.docker.com/)

---

## 📌 Executive Summary

**ChannelPro** is an enterprise-grade, distributor-centric supply chain, warehouse management, and billing intelligence platform designed to seamlessly connect all key operational nodes in the B2B distribution ecosystem:

$$\text{Manufacturer} \longrightarrow \text{Distributor} \longrightarrow \text{Warehouse Staff} \longrightarrow \text{Retailer}$$

It solves critical distribution friction points including **payment-gated dispatch holds**, **credit limit overruns**, **scarce stock allocation**, **FEFO/FIFO inventory aging discounts**, **RMA damaged goods reconciliation**, and **AI-driven demand forecasting & complaint intelligence**.

---

## 🧠 System Architecture & Capability Mind Map

```mermaid
mindmap
  root((ChannelPro Ecosystem))
    Distributor Core Operations
      Payment-Gated Stepper
      Credit Ledger & Audit Trail
      Exceptions Override Workflow
      Scarce Stock Allocation
    Supply Chain & Inventory
      Canonical Stock Movement Ledger
      Inbound Goods Receipt & PO Reconcile
      FEFO/FIFO Stock Batches
      Aging Stock Discount Engine
    Reverse Logistics (RMA)
      Retailer Damaged Goods Claims
      Manufacturer Return Batching
      Credit Note Reconciliation
    AI & Intelligence Suite
      Time-Series Demand Forecasting
      NLP Complaint Classifier
      Grounded RAG Assistant (pgvector)
    Deployment & Infrastructure
      Docker Compose Monorepo
      Render Cloud Monorepo CI/CD
      Supabase PostgreSQL with Vector Search
```

---

## 🏗️ High-Level System Architecture Diagram

```mermaid
flowchart TD
    subgraph ClientLayer["🖥️ Client Layer (Frontend)"]
        A["React 18 + Vite Single Page Application<br/>(Tailwind CSS / Operations Ledger UI)"]
        B["Mobile PWA & Android Container<br/>(Capacitor JS Engine)"]
    end

    subgraph APILayer["⚙️ Application Layer (Node.js Backend)"]
        C["Express 4 REST API Gateway<br/>(TypeScript & JWT Auth)"]
        D["Payment & Credit Gate State Machine"]
        E["Canonical Stock Movement Ledger Engine"]
        F["Warehouse Allocation Engine<br/>(Priority-Weighted & Pro-Rata)"]
    end

    subgraph MLLayer["🤖 Intelligence Layer (Python FastAPI)"]
        G["FastAPI ML Service Engine"]
        H["Demand Forecasting Model<br/>(Prophet / Holt-Winters)"]
        I["NLP Complaint Urgency & Fault Classifier"]
        J["Grounded RAG Policy Assistant<br/>(HuggingFace Embeddings)"]
    end

    subgraph DataLayer["💾 Data Layer (PostgreSQL 16)"]
        K[("PostgreSQL 16 Relational Storage")]
        L["pgvector Extension<br/>(384-dimensional RAG Vector Search)"]
    end

    A -->|REST API / HTTPS| C
    B -->|REST API / HTTPS| C
    C -->|Transactional SQL| K
    C -->|HTTP / Microservice Call| G
    G -->|Vector Similarity Search| L
    G -->|Statistical Querying| K
```

---

## 🔄 Order Lifecycle & Payment-Gated State Machine

```mermaid
sequenceDiagram
    autonumber
    actor Retailer
    participant API as Express API Server
    participant DB as PostgreSQL Database
    participant Alloc as Allocation Engine
    actor Distributor as Distributor Admin

    Retailer->>API: Submit Purchase Order (SKUs & Quantities)
    API->>DB: Check Retailer Credit Limit & Outstanding Balance
    alt Payment Mode = Prepaid OR Credit Limit Exceeded
        API-->>DB: Set Order Status = HELD (Hold Reason Logged)
        API-->>Retailer: Order HELD (Awaiting Exception / Bank RTGS)
        Distributor->>API: Review Exception Request & Approve Override
        API->>DB: Update Exception Status = APPROVED
    end
    API->>Alloc: Trigger Stock Allocation (Priority-Weighted / Pro-Rata)
    Alloc->>DB: Deduct Stock Batches & Log Stock Movement Ledger (OUT)
    API->>DB: Update Order Status = APPROVED & DISPATCHED
    API-->>Retailer: Order Dispatched with Live Tracking
```

---

## 🛠️ Technology Stack & Layer Matrix

| Layer | Technology | Purpose |
| :--- | :--- | :--- |
| **Frontend Framework** | **React 18 + Vite** | High-performance single page application with instant HMR |
| **Styling & UI System** | **Tailwind CSS + Operations Ledger UI** | High-density operational UI palette (`--paper`, `--ink`, `--slate`) |
| **Mobile Runtime** | **Capacitor 8** | Native Android container packaging & Progressive Web App (PWA) manifest |
| **Backend Runtime** | **Node.js 20 + TypeScript** | Strongly-typed RESTful API architecture |
| **API Framework** | **Express.js 4** | Modular routing, JWT middleware, & request validation |
| **ML & AI Engine** | **Python 3.10 + FastAPI + Uvicorn** | Asynchronous machine learning microservice |
| **Vector Search & RAG** | **pgvector (384-dim)** | Vector similarity search for grounded SOP & policy assistant |
| **Database** | **PostgreSQL 16** | Relational transactional store with ACID guarantees |
| **Containerization** | **Docker & Docker Compose** | Multi-container local orchestration |
| **Production Cloud** | **Railway Cloud Platform** | Continuous Deployment via GitHub webhooks (`git push`) |

---

## 🎨 Operations Ledger Design System

ChannelPro features a custom **Operations Ledger Design System** tailored for high-density logistics dashboards:

- **Typography**: 
  - `Space Grotesk` (Headings & Metrics)
  - `Inter` (UI Controls & Navigation)
  - `IBM Plex Mono` (SKUs, Order IDs, Monetary Values, & Ledger Deltas)

- **Color Tokens**:
  - `--paper`: `#FAFAF7` *(Graph-paper background overlay)*
  - `--ink`: `#1C2624` *(Primary text & high-contrast headers)*
  - `--slate`: `#46637A` *(Functional primary brand accent)*
  - `--green`: `#2F7D5B` *(Cleared / Sufficient Stock / Approved / Paid)*
  - `--amber`: `#B98026` *(Held / Credit Review / Awaiting Settlement)*
  - `--red`: `#B14A3D` *(Over Limit / Bad Debt / Discrepancy Flagged)*

---

## ✨ Key Features & Technical Workflows

1. **Payment-Gated Dispatch Stepper**  
   Strict 3-node state machine (`Placed` $\rightarrow$ `Payment Check` $\rightarrow$ `Approved`) enforcing prepaid terms, credit limits, and COD policies with a fully audited exception override workflow.

2. **Canonical Stock Movement Ledger (`IN` / `OUT`)**  
   Every inventory change generates an immutable ledger transaction recording source reference ID (`goods_receipt`, `order`, `adjustment`, `rma_return`), signed delta quantity, and balance after movement.

3. **Inbound Goods Receipt Verification**  
   Verifies manufacturer shipments against purchase orders, automatically flagging discrepancies and logging inbound stock entries into FEFO (First-Expired, First-Out) batches.

4. **Scarce Stock Allocation Engine**  
   When order demand exceeds warehouse stock, the engine executes **Priority-Weighted** (retailer tier based) or **Pro-Rata** fair-share allocation strategies.

5. **Aging-Stock Discount Engine**  
   Identifies near-expiry or slow-moving inventory exceeding 30, 60, and 90 day thresholds and auto-generates live discount coupons for retailers.

6. **RMA Damaged Goods & Credit Note Cycle**  
   Handles retailer damaged goods claims with photo evidence, batches return items per manufacturer, and reconciles credit notes.

7. **ML Demand Forecasting & Safety Stock**  
   Time-series algorithms compute per-retailer purchase velocity to calculate optimal Reorder Points (ROP) and safety stock levels.

8. **NLP Complaint Intelligence**  
   Classifies incoming retailer complaints by **urgency** (`high_defect` vs `routine`) and **fault origin** (`manufacturing_defect`, `delivery_handling`, `packaging_issue`).

9. **Grounded RAG AI Assistant (`pgvector`)**  
   SOP and return policy assistant answering retailer queries using semantic vector search grounded strictly in verified policy documentation.

---

## 🗄️ Database Schema ER Overview

```
                      +------------------+
                      |   manufacturers  |
                      +--------+---------+
                               | 1
                               |
                               | N
+------------------+  N      +-+----------------+      N +-------------------+
|    retailers     +---------+     products     +--------+   stock_batches   |
+--------+---------+         +-+----------------+        +-------------------+
         | 1                   | 1
         |                     |
         | N                   | N
+--------+---------+         +-+----------------+        +-------------------+
|      orders      +---------+    order_items   |        |  stock_movements  |
+--------+---------+         +------------------+        +-------------------+
         | 1
         |
         | N
+--------+---------+         +------------------+        +-------------------+
|     invoices     +---------+    exceptions    |        |  return_requests  |
+------------------+         +------------------+        +-------------------+
```

---

## 🚦 API Endpoints Reference

### 🔐 Authentication
* `POST /api/auth/login` — Authenticate user and issue JWT token

### 📦 Orders & Exceptions
* `GET /api/orders` — Fetch orders with filter criteria (status, retailer, date)
* `POST /api/orders` — Place new purchase order with payment checks
* `GET /api/exceptions` — Fetch pending credit limit exception requests
* `POST /api/exceptions/request` — Submit exception override request
* `POST /api/exceptions/approve` — Approve/Decline credit exception

### 🏭 Inventory & Warehouse
* `GET /api/inventory/products` — Retrieve product catalog with current stock
* `GET /api/inventory/stock-ledger` — Retrieve canonical stock movement log
* `GET /api/inventory/goods-receipts` — Get inbound PO goods receipt records
* `POST /api/inventory/confirm-receipt` — Confirm inbound shipment & log stock `IN`
* `GET /api/inventory/allocation-queue` — Preview warehouse allocation strategies

### 💰 Finance & Billing
* `GET /api/finance/billing` — Retrieve retailer invoices & payment ledgers
* `GET /api/finance/profit-loss` — Generate distributor P&L summary report

---

## 💻 Local Development Setup

### Prerequisites
- [Node.js 20+](https://nodejs.org/)
- [Docker & Docker Compose](https://www.docker.com/)
- [Python 3.10+](https://www.python.org/)

### Option 1: Quickstart with Docker Compose (Recommended)
```bash
# Clone the repository
git clone https://github.com/adarshhhgupta/channelpro.git
cd channelpro

# Build and start all 4 services (Postgres, ML, Backend, Frontend)
docker-compose up --build -d
```
Access the services at:
- **Frontend App**: `http://localhost:3000`
- **Backend API**: `http://localhost:5000`
- **ML Microservice**: `http://localhost:8000`
- **PostgreSQL Database**: `localhost:5432`

---

### Option 2: Monorepo Development Mode

#### 1. Backend API (Node.js / Express)
```bash
cd backend
npm install
npm run dev
```

#### 2. Frontend Application (React / Vite)
```bash
cd frontend
npm install
npm run dev
```

#### 3. ML Service (Python / FastAPI)
```bash
cd ml_service
pip install -r requirements.txt
uvicorn main:app --reload --port 8000
```

---

## ☁️ Production Deployment Architecture (Render + Supabase + is-a.dev)

### 🔗 Live URLs
* 🌐 **Production Web Application**: [https://channelpro-frontend.onrender.com](https://channelpro-frontend.onrender.com)
* 🏷️ **Custom Developer Domain**: `https://channelpro.is-a.dev` *(Active via GitHub PR #55057 on [is-a-dev/register](https://github.com/is-a-dev/register))*
* ⚙️ **Production Backend API**: [https://channelpro-backend.onrender.com/api/health](https://channelpro-backend.onrender.com/api/health)
* 🐘 **Database**: PostgreSQL 16 with `pgvector` hosted on [Supabase](https://supabase.com) (Session Pooler IPv4)

---

### 🔄 Deployment Evolution: From Railway to Render.com + Supabase

ChannelPro was originally hosted on [Railway.app](https://railway.app). However, following Railway's policy update where free accounts are limited to a 30-day / $5 trial credit before shutting down, the platform infrastructure was permanently migrated to a **100% Free Forever, Zero-Cost Production Stack**:

| Component | Platform | Free Tier Benefits | Role |
|---|---|---|---|
| **Frontend** | **[Render.com](https://render.com)** | Unlimited bandwidth, Global CDN edge network, zero cold start | Serves React 18 + Vite static build |
| **Backend API** | **[Render.com](https://render.com)** | 750 free server hours/month, automatic HTTPS/SSL | Express + Node.js API |
| **Database** | **[Supabase](https://supabase.com)** | 500 MB permanent PostgreSQL, native `pgvector`, never expires | Persistent relational & vector store |
| **Domain** | **[is-a.dev](https://is-a.dev)** | 100% free developer subdomain with automated SSL | `channelpro.is-a.dev` |

---

### 🚀 Continuous Deployment Workflow (CI/CD)

The project leverages Render's **Infrastructure-as-Code Blueprint** ([`render.yaml`](./render.yaml)):

```
[ Local Development ]                   [ GitHub Repository ]                  [ Render Production ]
1. Code & Test locally      ───>     2. git push origin main     ───>     3. Render Auto-Build & Deploy
   (localhost:3000)                                                          (Live in ~60 seconds)
```

1. **GitHub Integration**: Direct webhook sync with `adarshhhgupta/channelpro` on branch `main`.
2. **Automated Builds**: Every `git push origin main` triggers parallel background builds:
   * `channelpro-frontend`: Runs `npm install && npm run build` and updates the static CDN.
   * `channelpro-backend`: Compiles TypeScript and restarts the Express web service.
3. **Zero-Downtime Swaps**: Live traffic is only redirected once new builds pass health checks. If a build fails, Render maintains the previous working version online.

---

## 📄 License & Credits

Designed & Developed by **Adarsh Kumar Gupta** for supply chain and warehouse distribution intelligence.

Distributed under the **MIT License**.
