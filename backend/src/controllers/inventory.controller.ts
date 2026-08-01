import { Request, Response } from 'express';
import { db, StockMovement, GoodsReceipt } from '../db';
import { AllocationEngine, AllocationStrategy } from '../engines/allocation.engine';

export const getProducts = (req: Request, res: Response) => {
  const productsWithStatus = db.products.map(p => {
    const isBelowRop = p.currentStock <= p.reorderPoint;
    return {
      ...p,
      status: isBelowRop ? 'below_reorder' : 'healthy',
      statusPill: isBelowRop ? 'insufficient · below reorder point' : 'sufficient'
    };
  });
  res.json({ products: productsWithStatus });
};

export const getStockLedger = (req: Request, res: Response) => {
  const { sku } = req.query;
  let movements = [...db.stockMovements];

  if (sku) {
    movements = movements.filter(m => m.sku === sku);
  }

  // Calculate 30-day IN and OUT totals
  const thirtyDaysAgo = Date.now() - 30 * 86400000;
  const recentMovements = movements.filter(m => new Date(m.createdAt).getTime() >= thirtyDaysAgo);

  const inTotal = recentMovements.filter(m => m.type === 'IN').reduce((sum, m) => sum + m.delta, 0);
  const outTotal = Math.abs(recentMovements.filter(m => m.type === 'OUT').reduce((sum, m) => sum + m.delta, 0));

  const targetProd = sku ? db.products.find(p => p.sku === sku) : null;

  res.json({
    sku: sku || 'ALL',
    productName: targetProd ? targetProd.name : 'All System Products',
    currentBalance: targetProd ? targetProd.currentStock : db.products.reduce((sum, p) => sum + p.currentStock, 0),
    thirtyDayInTotal: inTotal,
    thirtyDayOutTotal: outTotal,
    movements
  });
};

export const getGoodsReceipts = (req: Request, res: Response) => {
  res.json({ receipts: db.goodsReceipts });
};

export const confirmGoodsReceipt = (req: Request, res: Response) => {
  const { receiptId, receivedQty, verifiedBy } = req.body;
  const receipt = db.goodsReceipts.find(r => r.id === receiptId);

  if (!receipt) {
    return res.status(404).json({ error: 'Goods receipt entry not found' });
  }

  const numericReceived = Number(receivedQty);
  receipt.receivedQty = numericReceived;
  receipt.discrepancy = numericReceived - receipt.orderedQty;
  receipt.verifiedBy = verifiedBy || 'Warehouse Staff';
  receipt.status = receipt.discrepancy !== 0 ? 'discrepancy_flagged' : 'verified';

  // Update product stock balance and record IN movement row on Stock Ledger
  const product = db.products.find(p => p.sku === receipt.sku);
  if (product) {
    product.currentStock += numericReceived;
    
    const newMovement: StockMovement = {
      id: `sm_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
      sku: receipt.sku,
      type: 'IN',
      delta: numericReceived,
      balanceAfter: product.currentStock,
      referenceType: 'goods_receipt',
      referenceId: receipt.id,
      referenceLabel: `Goods Receipt Verified (PO: ${receipt.poId}) - ${receipt.manufacturerName}`,
      createdAt: new Date().toISOString()
    };

    db.stockMovements.unshift(newMovement);
  }

  res.json({
    message: receipt.discrepancy !== 0 
      ? `Goods receipt verified with discrepancy (${receipt.discrepancy > 0 ? '+' : ''}${receipt.discrepancy} units)`
      : 'Goods receipt verified successfully and added to stock ledger',
    receipt,
    newBalance: product ? product.currentStock : undefined
  });
};

export const getAllocationQueue = (req: Request, res: Response) => {
  const { sku, strategy } = req.query;
  const targetSku = (sku as string) || 'CH-NICO-4MG';
  const targetStrategy = (strategy as AllocationStrategy) || 'priority-weighted';

  const result = AllocationEngine.allocateScarceStock(targetSku, targetStrategy);
  res.json(result);
};

export const getReturnRequests = (req: Request, res: Response) => {
  res.json({ returnRequests: db.returnRequests });
};
