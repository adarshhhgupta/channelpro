import { Request, Response } from 'express';
import { AllocationStrategy } from '../engines/allocation.engine';
import { handleRouteError } from '../repositories/errors';
import { activeStore } from '../repositories/store';

export const getProducts = async (req: Request, res: Response) => {
  try {
    const products = await activeStore.getProducts();
    return res.json({ products });
  } catch (err) {
    return handleRouteError(res, err);
  }
};

export const getStockLedger = async (req: Request, res: Response) => {
  try {
    const sku = typeof req.query.sku === 'string' ? req.query.sku : undefined;
    const ledger = await activeStore.getStockLedger(sku);
    return res.json(ledger);
  } catch (err) {
    return handleRouteError(res, err);
  }
};

export const getGoodsReceipts = async (req: Request, res: Response) => {
  try {
    const receipts = await activeStore.getGoodsReceipts();
    return res.json({ receipts });
  } catch (err) {
    return handleRouteError(res, err);
  }
};

export const confirmGoodsReceipt = async (req: Request, res: Response) => {
  try {
    const { receiptId, receivedQty, verifiedBy } = req.body;
    const result = await activeStore.confirmGoodsReceipt({
      receiptId,
      receivedQty: Number(receivedQty),
      verifiedBy: verifiedBy || req.user?.email,
    });
    return res.json(result);
  } catch (err) {
    return handleRouteError(res, err);
  }
};

export const getAllocationQueue = async (req: Request, res: Response) => {
  try {
    const targetSku = typeof req.query.sku === 'string' ? req.query.sku : 'CH-NICO-4MG';
    const targetStrategy: AllocationStrategy =
      req.query.strategy === 'pro-rata' ? 'pro-rata' : 'priority-weighted';
    const result = await activeStore.getAllocationQueue(targetSku, targetStrategy);
    return res.json(result);
  } catch (err) {
    return handleRouteError(res, err);
  }
};

export const getReturnRequests = async (req: Request, res: Response) => {
  try {
    let returnRequests = await activeStore.getReturnRequests();
    if (req.user?.role === 'retailer' && req.user.retailerId) {
      returnRequests = returnRequests.filter((r) => r.retailerId === req.user?.retailerId);
    }
    return res.json({ returnRequests });
  } catch (err) {
    return handleRouteError(res, err);
  }
};

export const createReturnRequest = async (req: Request, res: Response) => {
  try {
    const { retailerId, sku, quantity, reason } = req.body;
    const effectiveRetailerId =
      req.user?.role === 'retailer' && req.user.retailerId ? req.user.retailerId : retailerId;
    const returnRequest = await activeStore.createReturnRequest({
      retailerId: effectiveRetailerId,
      sku,
      quantity: Number(quantity),
      reason,
    });
    return res.status(201).json({ message: 'Return request logged', returnRequest });
  } catch (err) {
    return handleRouteError(res, err);
  }
};

export const verifyReturnRequest = async (req: Request, res: Response) => {
  try {
    const returnRequest = await activeStore.verifyReturnRequest(req.params.id);
    return res.json({ message: 'Return request verified', returnRequest });
  } catch (err) {
    return handleRouteError(res, err);
  }
};

export const getReturnBatches = async (req: Request, res: Response) => {
  try {
    const result = await activeStore.getReturnBatches();
    return res.json(result);
  } catch (err) {
    return handleRouteError(res, err);
  }
};

export const batchReturns = async (req: Request, res: Response) => {
  try {
    const { manufacturerId, manufacturer } = req.body;
    const target = manufacturerId || manufacturer;
    const result = await activeStore.batchReturns(target);
    return res.status(201).json({ message: 'Return batch created', ...result });
  } catch (err) {
    return handleRouteError(res, err);
  }
};

export const shipReturnBatch = async (req: Request, res: Response) => {
  try {
    const batch = await activeStore.shipReturnBatch(req.params.id);
    return res.json({ message: 'Return batch shipped to manufacturer', batch });
  } catch (err) {
    return handleRouteError(res, err);
  }
};

export const issueCreditNote = async (req: Request, res: Response) => {
  try {
    const result = await activeStore.issueCreditNote(req.params.id);
    return res.status(201).json({ message: 'Credit note issued', ...result });
  } catch (err) {
    return handleRouteError(res, err);
  }
};
