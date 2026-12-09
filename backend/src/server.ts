import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import { demoLogin, login } from './controllers/auth.controller';
import { loginRateLimiter, requireAuth, requireRole } from './middleware/auth';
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
import { closePool } from './lib/pg';
import { handleRouteError } from './repositories/errors';
import { activeStore } from './repositories/store';

export const app = express();
const PORT = process.env.PORT || 5000;

app.use(cors());
app.use(express.json());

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

// Manufacturer Facing Routes
app.get('/api/manufacturer/pos', requireAuth, requireRole('manufacturer', 'distributor'), async (req, res) => {
  try {
    const purchaseOrders = await activeStore.getManufacturerPOs();
    return res.json({ purchaseOrders });
  } catch (err) {
    return handleRouteError(res, err);
  }
});

app.post('/api/manufacturer/update-status', requireAuth, requireRole('manufacturer', 'distributor'), async (req, res) => {
  try {
    const { poId, status } = req.body;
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
