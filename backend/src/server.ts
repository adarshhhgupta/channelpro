import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import { demoLogin, login } from './controllers/auth.controller';
import { askDataRateLimiter, loginRateLimiter, requireAuth, requireRole } from './middleware/auth';
import { askAssistant } from './controllers/assistant.controller';
import { askData } from './controllers/textsql.controller';
import { mcpHttpHandler } from './mcp/server';
import {
  approveException,
  declineException,
  getExceptions,
  getOrders,
  placeOrder,
  requestException,
} from './controllers/orders.controller';
import {
  batchReturns,
  confirmGoodsReceipt,
  createReturnRequest,
  getAllocationQueue,
  getGoodsReceipts,
  getProducts,
  getReturnBatches,
  getReturnRequests,
  getStockLedger,
  issueCreditNote,
  shipReturnBatch,
  verifyReturnRequest,
} from './controllers/inventory.controller';
import { getBillingAndInvoices, getProfitAndLoss, payInvoice } from './controllers/finance.controller';
import {
  approvePurchaseOrderHandler,
  createReorderDraftsHandler,
  deliverOrderHandler,
  dispatchOrderHandler,
  getClearanceHandler,
  getForecastHandler,
  getReceivablesHandler,
  getRemindersHandler,
  getReorderPlanHandler,
  parseOrderMessageHandler,
  sendReminderHandler,
} from './controllers/insights.controller';
import { booksCommand, booksReport } from './controllers/books.controller';
import { requireWorkspace, wsAction, wsLogin, wsPinLogin, wsPublicInfo, wsSignup, wsState } from './controllers/workspace.controller';
import { ensureDemoWorkspace } from './services/workspace.demo';
import { ForbiddenError } from './repositories/errors';
import { closePool } from './lib/pg';
import { handleRouteError } from './repositories/errors';
import { activeStore } from './repositories/store';

export const app = express();
const PORT = process.env.PORT || 5000;

app.use(cors());
app.use(express.json({ limit: '2mb' }));

// Health Check
app.get('/', (req, res) => {
  res.json({
    message: 'ChannelPro Backend API is online',
    status: 'healthy',
    store: activeStore.mode,
    healthCheck: '/api/health',
  });
});

app.get('/api/health', async (req, res) => {
  const health = await activeStore.healthCheck();
  if (!health.ok) {
    return res.status(503).json({
      status: 'unhealthy',
      service: 'ChannelPro Backend API',
      store: health.mode,
      error: health.error,
      timestamp: new Date().toISOString(),
    });
  }
  return res.json({
    status: 'healthy',
    service: 'ChannelPro Backend API',
    store: health.mode,
    commit: process.env.RENDER_GIT_COMMIT || null,
    timestamp: new Date().toISOString(),
  });
});

// Auth Routes
app.post('/api/auth/login', loginRateLimiter, login);
app.post('/api/auth/demo-login', loginRateLimiter, demoLogin);

// Orders & Exceptions Routes
app.get('/api/orders', requireAuth, requireRole('distributor', 'retailer', 'warehouse_staff'), getOrders);
app.post('/api/orders', requireAuth, requireRole('distributor', 'retailer'), placeOrder);
app.post('/api/exceptions/request', requireAuth, requireRole('distributor', 'retailer'), requestException);
app.post('/api/exceptions/approve', requireAuth, requireRole('distributor'), approveException);
app.post('/api/exceptions/decline', requireAuth, requireRole('distributor'), declineException);
app.get('/api/exceptions', requireAuth, requireRole('distributor', 'retailer'), getExceptions);

// Inventory & Warehouse Routes
app.get('/api/products', requireAuth, getProducts);
app.get('/api/stock-ledger', requireAuth, requireRole('distributor', 'warehouse_staff'), getStockLedger);
app.get('/api/goods-receipts', requireAuth, requireRole('distributor', 'warehouse_staff', 'manufacturer'), getGoodsReceipts);
app.post('/api/goods-receipts/confirm', requireAuth, requireRole('warehouse_staff', 'distributor'), confirmGoodsReceipt);
app.get('/api/allocation-queue', requireAuth, requireRole('distributor', 'warehouse_staff'), getAllocationQueue);

// Returns / RMA Routes
app.get('/api/returns', requireAuth, requireRole('distributor', 'warehouse_staff', 'retailer', 'manufacturer'), getReturnRequests);
app.post('/api/returns', requireAuth, requireRole('retailer', 'distributor'), createReturnRequest);
app.post('/api/returns/:id/verify', requireAuth, requireRole('warehouse_staff', 'distributor'), verifyReturnRequest);
app.get('/api/returns/batches', requireAuth, requireRole('distributor', 'warehouse_staff', 'manufacturer'), getReturnBatches);
app.post('/api/returns/batch', requireAuth, requireRole('warehouse_staff', 'distributor'), batchReturns);
app.post('/api/returns/batches/:id/ship', requireAuth, requireRole('warehouse_staff', 'distributor'), shipReturnBatch);
app.post('/api/returns/batches/:id/credit-note', requireAuth, requireRole('manufacturer', 'distributor'), issueCreditNote);

// Finance Routes
app.get('/api/finance/billing', requireAuth, requireRole('distributor'), getBillingAndInvoices);
app.post('/api/finance/invoices/:id/pay', requireAuth, requireRole('distributor', 'retailer'), payInvoice);
app.get('/api/finance/pnl', requireAuth, requireRole('distributor'), getProfitAndLoss);

// Receivables, reminders & UPI links (reminders are simulated, no external API)
app.get('/api/finance/receivables', requireAuth, requireRole('distributor'), getReceivablesHandler);
app.get('/api/finance/reminders', requireAuth, requireRole('distributor'), getRemindersHandler);
app.post('/api/finance/receivables/:invoiceId/remind', requireAuth, requireRole('distributor'), sendReminderHandler);

// Demand forecasting & auto-reorder
app.get('/api/insights/forecast', requireAuth, requireRole('distributor', 'warehouse_staff'), getForecastHandler);
app.get('/api/insights/reorder', requireAuth, requireRole('distributor', 'warehouse_staff'), getReorderPlanHandler);
app.post('/api/insights/reorder/drafts', requireAuth, requireRole('distributor'), createReorderDraftsHandler);
app.post('/api/purchase-orders/:id/approve', requireAuth, requireRole('distributor'), approvePurchaseOrderHandler);

// Aging / near-expiry clearance offers
app.get('/api/insights/clearance', requireAuth, getClearanceHandler);

// WhatsApp-style order intake & fulfilment
app.post('/api/orders/parse-message', requireAuth, requireRole('distributor', 'retailer'), parseOrderMessageHandler);
app.post('/api/orders/:id/dispatch', requireAuth, requireRole('distributor', 'warehouse_staff'), dispatchOrderHandler);
app.post('/api/orders/:id/deliver', requireAuth, requireRole('distributor', 'warehouse_staff'), deliverOrderHandler);

// Books: Tally-style accounting (vouchers, bill-wise, GST, credit control, godowns, cost centres)
app.get('/api/books/reports/:name', requireAuth, requireRole('distributor', 'warehouse_staff'), booksReport);
app.post('/api/books/reports/:name', requireAuth, requireRole('distributor', 'warehouse_staff'), booksReport);
app.post('/api/books/commands/:name', requireAuth, requireRole('distributor', 'warehouse_staff'), booksCommand);

// Workspaces: each subscribed distributor's own data, staff, retailers and manufacturers
app.get('/api/ws/info', wsPublicInfo);
app.post('/api/ws/signup', loginRateLimiter, wsSignup);
app.post('/api/ws/login', loginRateLimiter, wsLogin);
app.post('/api/ws/pin-login', loginRateLimiter, wsPinLogin);
app.get('/api/ws/state', requireWorkspace, wsState);
app.post('/api/ws/actions/:name', requireWorkspace, wsAction);
app.post('/api/ws/assistant/ask', requireWorkspace, askAssistant);
app.post('/api/ws/ask-data', requireWorkspace, askDataRateLimiter, askData);

// MCP endpoint (read-only live-data tools for the assistant). Workspace-token auth, owner only.
app.post('/mcp', requireWorkspace, mcpHttpHandler);
app.all('/mcp', (_req, res) => res.status(405).json({ error: 'Use POST' }));

// Manufacturer Facing Routes
app.get('/api/manufacturer/pos', requireAuth, requireRole('manufacturer', 'distributor'), async (req, res) => {
  try {
    let purchaseOrders = await activeStore.getManufacturerPOs();
    if (req.user?.role === 'manufacturer') {
      // Drafts are internal to the distributor until approved and sent.
      purchaseOrders = purchaseOrders.filter(
        (po) =>
          po.status !== 'drafted' &&
          (!req.user?.manufacturerId || po.manufacturerId === req.user.manufacturerId)
      );
    }
    return res.json({ purchaseOrders });
  } catch (err) {
    return handleRouteError(res, err);
  }
});

app.post('/api/manufacturer/update-status', requireAuth, requireRole('manufacturer', 'distributor'), async (req, res) => {
  try {
    const { poId, status } = req.body;
    if (req.user?.role === 'manufacturer') {
      const existing = (await activeStore.getManufacturerPOs()).find((po) => po.id === poId);
      if (
        !existing ||
        existing.status === 'drafted' ||
        status === 'drafted' ||
        (req.user.manufacturerId && existing.manufacturerId !== req.user.manufacturerId)
      ) {
        throw new ForbiddenError('Manufacturers can only update sent purchase orders addressed to them');
      }
    }
    const purchaseOrder = await activeStore.updateManufacturerPOStatus(poId, status);
    return res.json({
      message: `Purchase order ${poId} status updated to ${status}`,
      ...(purchaseOrder ? { purchaseOrder } : {}),
    });
  } catch (err) {
    return handleRouteError(res, err);
  }
});

if (require.main === module) {
  ensureDemoWorkspace().catch((err) => console.error('[ws] Could not create the demo workspace:', err instanceof Error ? err.message : err));
  const server = app.listen(PORT, () => {
    console.log(
      `[store] Active store: ${activeStore.mode}` +
        (activeStore.mode === 'memory' ? ' (DATABASE_URL not set)' : '')
    );
    console.log(`ChannelPro Backend API listening on port ${PORT}`);
  });

  const shutdown = async (signal: string) => {
    console.log(`[server] Received ${signal}, shutting down gracefully...`);
    server.close(async () => {
      await closePool().catch((err) => console.error('[pg] Error closing pool:', err));
      process.exit(0);
    });
  };

  process.on('SIGTERM', () => void shutdown('SIGTERM'));
  process.on('SIGINT', () => void shutdown('SIGINT'));
}
