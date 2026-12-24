import 'dotenv/config';
import express from 'express';
import { demoLogin } from './controllers/auth.controller';
import { askDataRateLimiter, clientErrorLimiter, guessLimiter, loginRateLimiter, requireAuth, requireRole } from './middleware/auth';
import { ask, askAssistant, askPolicy } from './controllers/assistant.controller';
import * as ops from './controllers/ops.controller';
import { askData } from './controllers/textsql.controller';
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
  getGoodsReceipts,
  getProducts,
  getReturnBatches,
  getReturnRequests,
  getStockLedger,
  issueCreditNote,
  shipReturnBatch,
  verifyReturnRequest,
} from './controllers/inventory.controller';
import { getBillingAndInvoices, payInvoice } from './controllers/finance.controller';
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
import { requireToken, requireWorkspace, wsAction, wsChangeLogin, wsDemo, wsLogin, wsPinLogin, wsPublicInfo, wsReset, wsSignup, wsState } from './controllers/workspace.controller';
import { forecastFor, planDeliveries, riskFor } from './services/smart.service';
import { ForbiddenError } from './repositories/errors';
import { logger } from './lib/logger';
import { probeStore, runLifecycle, startUp, startup } from './lifecycle';
import { eventLoopLagMs, installErrorHandler, installSafety, safe } from './middleware/safety';
import { activeWsStore, FileWsStore, loadWorkspace } from './repositories/workspace.store';
import { handleRouteError } from './repositories/errors';
import { activeStore } from './repositories/store';

export const app = express();
const PORT = process.env.PORT || 5000;

installSafety(app);

// Health Check
app.get('/', (req, res) => {
  res.json({
    message: 'ChannelPro Backend API is online',
    status: 'healthy',
    store: activeStore.mode,
    healthCheck: '/api/health',
  });
});

/**
 * Render restarts the service when this fails, so it must not fail because the database blinked:
 * restarting a working server makes an outage worse. Before the first successful start it does fail,
 * which makes Render keep the previous version live instead of switching to a broken one.
 */
app.get('/api/health', safe(async (_req, res) => {
  const { ready, error: startError } = startup;
  const health = ready ? await probeStore() : { ok: false, error: startError || 'starting' };
  const status = health.ok ? 'healthy' : ready ? 'degraded' : 'starting';
  return res.status(ready ? 200 : 503).json({
    status,
    service: 'ChannelPro Backend API',
    store: activeStore.mode,
    commit: process.env.RENDER_GIT_COMMIT || null,
    uptimeSec: Math.round(process.uptime()),
    readyAfterSec: startup.readyAfterSec,
    memoryMb: Math.round(process.memoryUsage().rss / 1048576),
    eventLoopLagMs: eventLoopLagMs(),
    timestamp: new Date().toISOString(),
  });
}));

/** For uptime monitors: fails whenever people could not actually use the app. */
app.get('/api/ready', safe(async (_req, res) => {
  const ok = startup.ready && (await probeStore()).ok;
  return res.status(ok ? 200 : 503).json({ ready: ok });
}));

// Auth Routes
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
app.post('/api/ws/demo', wsDemo);
app.post('/api/ws/signup', loginRateLimiter, wsSignup);
app.post('/api/ws/login', loginRateLimiter, guessLimiter, wsLogin);
app.post('/api/ws/pin-login', loginRateLimiter, guessLimiter, wsPinLogin);
app.post('/api/ws/reset', loginRateLimiter, guessLimiter, wsReset);
app.post('/api/ws/my-login', loginRateLimiter, requireToken, wsChangeLogin);
app.get('/api/ws/state', requireToken, wsState);
app.post('/api/ws/actions/:name', requireToken, wsAction);
app.post('/api/ws/assistant/ask', requireWorkspace, askDataRateLimiter, safe(askAssistant));
app.post('/api/assistant/ask', askPolicy);
app.post('/api/ws/ask', requireWorkspace, askDataRateLimiter, safe(ask));

// Smart tools for the owner (heavy work runs on a worker thread)
app.get('/api/ws/insights/forecast', requireWorkspace, ops.ownerRoute(async (_req, acc) => forecastFor(await loadWorkspace(acc.tenantId), new Date().toISOString())));
app.get('/api/ws/insights/risk', requireWorkspace, ops.ownerRoute(async (_req, acc) => riskFor(await loadWorkspace(acc.tenantId), new Date().toISOString())));
app.post('/api/ws/routes/plan', requireWorkspace, ops.ownerRoute(async (req, acc) => planDeliveries(await loadWorkspace(acc.tenantId), req.body || {})));

// Audit trail
app.get('/api/ws/audit', requireWorkspace, ops.getAudit);
app.get('/api/ws/audit/verify', requireWorkspace, ops.verifyAudit);

// Connected services, online payments and WhatsApp orders
app.get('/api/ws/integrations', requireWorkspace, ops.getIntegrations);
app.put('/api/ws/integrations/:provider', requireWorkspace, ops.putIntegration);
app.delete('/api/ws/integrations/:provider', requireWorkspace, ops.deleteIntegration);
app.post('/api/ws/payments/link', requireWorkspace, ops.createPaymentLink);
app.post('/api/ws/messages/parse', requireWorkspace, ops.parseMessage);
app.post('/api/webhooks/razorpay/:tenantId', safe(ops.razorpayWebhook));
app.get('/api/webhooks/whatsapp/:tenantId', safe(ops.whatsappVerify));
app.post('/api/webhooks/whatsapp/:tenantId', safe(ops.whatsappWebhook));
app.post('/api/client-errors', clientErrorLimiter, ops.clientError);
app.post('/api/ws/ask-data', requireWorkspace, askDataRateLimiter, safe(askData));

// MCP endpoint (read-only live-data tools for the assistant). Workspace-token auth, owner only.
// Its libraries are a quarter of the server's code, so they are loaded only when somebody uses it.
app.post('/mcp', requireWorkspace, safe(async (req, res) => (await import('./mcp/server')).mcpHttpHandler(req, res)));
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

installErrorHandler(app);

if (require.main === module) {
  const server = app.listen(PORT, () => {
    logger.info({ port: PORT, store: activeWsStore.mode }, 'ChannelPro backend listening');
    if (activeWsStore instanceof FileWsStore) logger.info({ distributors: activeWsStore.found, folder: activeWsStore.folder }, 'No database is set, so accounts are kept on this computer');
  });
  // Longer than Render's proxy keeps connections, so we never close one it is about to reuse.
  server.keepAliveTimeout = 120_000;
  server.headersTimeout = 125_000;
  server.requestTimeout = 90_000;
  void startUp();
  runLifecycle(server);
}
