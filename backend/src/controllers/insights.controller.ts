import { Request, Response } from 'express';
import { handleRouteError } from '../repositories/errors';
import { activeStore } from '../repositories/store';
import {
  approvePurchaseOrder,
  createReorderDrafts,
  getClearance,
  getForecasts,
  getReceivables,
  getReminderLog,
  getReorderPlan,
  parseWhatsAppOrder,
  sendReminder,
} from '../services/insights.service';

export const getForecastHandler = async (req: Request, res: Response) => {
  try {
    const sku = typeof req.query.sku === 'string' ? req.query.sku : undefined;
    const forecasts = await getForecasts(activeStore, sku);
    return res.json({ model: "Holt's linear exponential smoothing", forecasts });
  } catch (err) {
    return handleRouteError(res, err);
  }
};

export const getReorderPlanHandler = async (_req: Request, res: Response) => {
  try {
    return res.json(await getReorderPlan(activeStore));
  } catch (err) {
    return handleRouteError(res, err);
  }
};

export const createReorderDraftsHandler = async (req: Request, res: Response) => {
  try {
    const skus = Array.isArray(req.body?.skus) ? req.body.skus.filter((s: unknown) => typeof s === 'string') : undefined;
    const result = await createReorderDrafts(activeStore, skus);
    return res.status(201).json({ message: `${result.created.length} draft purchase order(s) created`, ...result });
  } catch (err) {
    return handleRouteError(res, err);
  }
};

export const approvePurchaseOrderHandler = async (req: Request, res: Response) => {
  try {
    const po = await approvePurchaseOrder(activeStore, req.params.id);
    return res.json({ message: `Purchase order ${po.id} sent to ${po.manufacturerName}`, purchaseOrder: po });
  } catch (err) {
    return handleRouteError(res, err);
  }
};

export const getClearanceHandler = async (_req: Request, res: Response) => {
  try {
    return res.json(await getClearance(activeStore));
  } catch (err) {
    return handleRouteError(res, err);
  }
};

export const getReceivablesHandler = async (_req: Request, res: Response) => {
  try {
    return res.json(await getReceivables(activeStore));
  } catch (err) {
    return handleRouteError(res, err);
  }
};

export const sendReminderHandler = async (req: Request, res: Response) => {
  try {
    const reminder = await sendReminder(activeStore, req.params.invoiceId);
    return res.status(201).json({ message: 'Reminder queued (simulated WhatsApp send)', reminder });
  } catch (err) {
    return handleRouteError(res, err);
  }
};

export const getRemindersHandler = async (_req: Request, res: Response) => {
  try {
    return res.json({ reminders: getReminderLog() });
  } catch (err) {
    return handleRouteError(res, err);
  }
};

export const parseOrderMessageHandler = async (req: Request, res: Response) => {
  try {
    return res.json(await parseWhatsAppOrder(activeStore, req.body?.text));
  } catch (err) {
    return handleRouteError(res, err);
  }
};

export const dispatchOrderHandler = async (req: Request, res: Response) => {
  try {
    const order = await activeStore.updateOrderFulfilment(req.params.id, 'dispatched');
    return res.json({ message: `Order ${order.id} dispatched`, order });
  } catch (err) {
    return handleRouteError(res, err);
  }
};

export const deliverOrderHandler = async (req: Request, res: Response) => {
  try {
    const order = await activeStore.updateOrderFulfilment(req.params.id, 'delivered');
    return res.json({ message: `Order ${order.id} delivered`, order });
  } catch (err) {
    return handleRouteError(res, err);
  }
};
