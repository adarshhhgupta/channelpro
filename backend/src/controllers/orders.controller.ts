import { Request, Response } from 'express';
import { db, Order, ExceptionRequest } from '../db';

export const getOrders = (req: Request, res: Response) => {
  const { filter, role, retailerId } = req.query;
  let ordersList = [...db.orders];

  if (role === 'retailer' && retailerId) {
    ordersList = ordersList.filter(o => o.retailerId === retailerId);
  }

  if (filter === 'cleared' || filter === 'approved') {
    ordersList = ordersList.filter(o => o.status === 'approved' || o.status === 'dispatched' || o.status === 'delivered');
  } else if (filter === 'held') {
    ordersList = ordersList.filter(o => o.status === 'held');
  } else if (filter === 'blocked') {
    ordersList = ordersList.filter(o => o.status === 'held' && o.holdReason?.includes('Credit Limit'));
  }

  res.json({ orders: ordersList, count: ordersList.length });
};

export const placeOrder = (req: Request, res: Response) => {
  const { retailerId, items, paymentMode } = req.body;
  const retailer = db.retailers.find(r => r.id === retailerId);

  if (!retailer) {
    return res.status(404).json({ error: 'Retailer not found' });
  }

  let totalAmount = 0;
  const orderItems = items.map((item: any) => {
    const prod = db.products.find(p => p.sku === item.sku);
    const unitPrice = prod ? prod.unitPrice : 100;
    const subtotal = unitPrice * item.quantity;
    totalAmount += subtotal;
    return {
      sku: item.sku,
      requestedQty: item.quantity,
      allocatedQty: item.quantity,
      unitPrice
    };
  });

  const orderId = `PO-${Math.floor(2220 + Math.random() * 100)}`;
  const effectiveMode = paymentMode || retailer.paymentMode;

  // Evaluate Payment Gate State Machine
  let status: Order['status'] = 'placed';
  let holdReason: string | undefined = undefined;

  if (effectiveMode === 'prepaid-only') {
    status = 'held';
    holdReason = 'Prepaid terms: Awaiting payment confirmation';
  } else if (effectiveMode === 'credit-limit') {
    const projectedBalance = retailer.outstandingBalance + totalAmount;
    if (projectedBalance > retailer.creditLimit) {
      status = 'held';
      holdReason = `Credit Limit Exceeded (Limit: ₹${retailer.creditLimit.toLocaleString()}, Projected: ₹${projectedBalance.toLocaleString()})`;
    } else {
      status = 'approved';
      retailer.outstandingBalance += totalAmount;
    }
  } else {
    // COD or approved
    status = 'approved';
  }

  const newOrder: Order = {
    id: orderId,
    retailerId: retailer.id,
    retailerName: retailer.name,
    status,
    paymentMode: effectiveMode,
    totalAmount,
    holdReason,
    createdAt: new Date().toISOString(),
    items: orderItems
  };

  db.orders.unshift(newOrder);

  // If approved, create OUT stock movement ledger entry
  if (status === 'approved') {
    for (const item of orderItems) {
      const prod = db.products.find(p => p.sku === item.sku);
      if (prod) {
        prod.currentStock = Math.max(0, prod.currentStock - item.requestedQty);
        db.stockMovements.unshift({
          id: `sm_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
          sku: item.sku,
          type: 'OUT',
          delta: -item.requestedQty,
          balanceAfter: prod.currentStock,
          referenceType: 'order',
          referenceId: orderId,
          referenceLabel: `Dispatch for Order ${orderId} (${retailer.name})`,
          createdAt: new Date().toISOString()
        });
      }
    }
  }

  res.status(201).json({ message: 'Order placed successfully', order: newOrder });
};

export const requestException = (req: Request, res: Response) => {
  const { orderId, requestedBy, reason } = req.body;
  const order = db.orders.find(o => o.id === orderId);

  if (!order) {
    return res.status(404).json({ error: 'Order not found' });
  }

  if (!reason || reason.trim().length < 10) {
    return res.status(400).json({ error: 'A valid mandatory reason (min 10 characters) is required for exception requests' });
  }

  const exceptionReq: ExceptionRequest = {
    id: `EX-${Math.floor(402 + Math.random() * 100)}`,
    orderId: order.id,
    retailerId: order.retailerId,
    retailerName: order.retailerName,
    requestedBy: requestedBy || 'Retailer Staff',
    reason,
    amount: order.totalAmount,
    status: 'pending',
    createdAt: new Date().toISOString()
  };

  db.exceptions.unshift(exceptionReq);
  order.holdReason = `Exception Pending Review: ${reason}`;

  res.json({ message: 'Exception request submitted', exception: exceptionReq });
};

export const approveException = (req: Request, res: Response) => {
  const { exceptionId, approvedBy } = req.body;
  const ex = db.exceptions.find(e => e.id === exceptionId);

  if (!ex) {
    return res.status(404).json({ error: 'Exception request not found' });
  }

  ex.status = 'approved';
  ex.approvedBy = approvedBy || 'Distributor Manager';
  ex.approvedAt = new Date().toISOString();

  // Find associated order and approve dispatch
  const order = db.orders.find(o => o.id === ex.orderId);
  if (order) {
    order.status = 'approved';
    order.holdReason = undefined;

    // Deduct stock and write OUT movement row
    for (const item of order.items) {
      const prod = db.products.find(p => p.sku === item.sku);
      if (prod) {
        prod.currentStock = Math.max(0, prod.currentStock - item.requestedQty);
        db.stockMovements.unshift({
          id: `sm_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
          sku: item.sku,
          type: 'OUT',
          delta: -item.requestedQty,
          balanceAfter: prod.currentStock,
          referenceType: 'order',
          referenceId: order.id,
          referenceLabel: `Exception Override Approved: Dispatch ${order.id} (${order.retailerName})`,
          createdAt: new Date().toISOString()
        });
      }
    }
  }

  res.json({ message: 'Exception approved, order released for dispatch', exception: ex, order });
};
