import { Request, Response } from 'express';
import { handleRouteError } from '../repositories/errors';
import { activeStore } from '../repositories/store';

export const getBillingAndInvoices = async (req: Request, res: Response) => {
  try {
    const billing = await activeStore.getBillingAndInvoices();
    return res.json(billing);
  } catch (err) {
    return handleRouteError(res, err);
  }
};

export const payInvoice = async (req: Request, res: Response) => {
  try {
    const result = await activeStore.payInvoice(req.params.id);
    return res.json({ message: 'Invoice marked paid', ...result });
  } catch (err) {
    return handleRouteError(res, err);
  }
};

export const getProfitAndLoss = async (req: Request, res: Response) => {
  try {
    const pnl = await activeStore.getProfitAndLoss();
    return res.json(pnl);
  } catch (err) {
    return handleRouteError(res, err);
  }
};
