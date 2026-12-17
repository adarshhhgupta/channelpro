import { Request, Response } from 'express';
import { handleRouteError } from '../repositories/errors';
import { prepareOrder } from '../services/books.service';
import { activeStore } from '../repositories/store';

export const getOrders = async (req: Request, res: Response) => {
  try {
    const { filter, role, retailerId } = req.query;
    const isRetailerUser = req.user?.role === 'retailer';
    const effectiveRole = isRetailerUser ? 'retailer' : typeof role === 'string' ? role : undefined;
    const effectiveRetailerId =
      isRetailerUser && req.user?.retailerId
        ? req.user.retailerId
        : typeof retailerId === 'string'
        ? retailerId
        : undefined;

    const orders = await activeStore.getOrders({
      filter: typeof filter === 'string' ? filter : undefined,
      role: effectiveRole,
      retailerId: effectiveRetailerId,
    });
    return res.json({ orders, count: orders.length });
  } catch (err) {
    return handleRouteError(res, err);
  }
};

export const placeOrder = async (req: Request, res: Response) => {
  try {
    const { retailerId, items, paymentMode, applyClearance, overrideCredit } = req.body;
    const effectiveRetailerId =
      req.user?.role === 'retailer' && req.user.retailerId ? req.user.retailerId : retailerId;
    // Tally-style credit control and alternate units ("2 Carton" -> 48 Packs).
    const prepared = await prepareOrder(effectiveRetailerId, items);
    // A credit block does not reject the order: it is held for an exception
    // approval, the same path as a credit-limit breach. A distributor can skip
    // the hold explicitly with overrideCredit: true.
    const canOverride = req.user?.role === 'distributor' && overrideCredit === true;
    const creditHoldReason =
      prepared.credit?.status === 'block' && !canOverride
        ? `Credit Hold: ${prepared.credit.reasons.join('; ')}`.slice(0, 250)
        : undefined;
    const order = await activeStore.placeOrder({
      retailerId: effectiveRetailerId,
      items: prepared.items,
      paymentMode,
      applyClearance: applyClearance === true,
      creditHoldReason,
    });
    return res.status(201).json({
      message: 'Order placed successfully',
      order,
      ...(prepared.credit
        ? { creditCheck: { status: prepared.credit.status, reasons: prepared.credit.reasons, overridden: prepared.credit.status === 'block' && canOverride } }
        : {}),
    });
  } catch (err) {
    return handleRouteError(res, err);
  }
};

export const getExceptions = async (req: Request, res: Response) => {
  try {
    let exceptions = await activeStore.getExceptions();
    if (req.user?.role === 'retailer' && req.user.retailerId) {
      exceptions = exceptions.filter((e) => e.retailerId === req.user?.retailerId);
    }
    return res.json({ exceptions });
  } catch (err) {
    return handleRouteError(res, err);
  }
};

export const requestException = async (req: Request, res: Response) => {
  try {
    const { orderId, requestedBy, reason } = req.body;
    const exception = await activeStore.requestException({
      orderId,
      requestedBy: requestedBy || req.user?.email,
      reason,
    });
    return res.json({ message: 'Exception request submitted', exception });
  } catch (err) {
    return handleRouteError(res, err);
  }
};

export const approveException = async (req: Request, res: Response) => {
  try {
    const { exceptionId, approvedBy } = req.body;
    const { exception, order } = await activeStore.approveException({
      exceptionId,
      approvedBy: approvedBy || req.user?.email,
    });
    return res.json({
      message: 'Exception approved, order released for dispatch',
      exception,
      order,
    });
  } catch (err) {
    return handleRouteError(res, err);
  }
};

export const declineException = async (req: Request, res: Response) => {
  try {
    const { exceptionId, declinedBy } = req.body;
    const exception = await activeStore.declineException({
      exceptionId,
      declinedBy: declinedBy || req.user?.email,
    });
    return res.json({ message: 'Exception declined', exception });
  } catch (err) {
    return handleRouteError(res, err);
  }
};
