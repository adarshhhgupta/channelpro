import { Request, Response } from 'express';
import { db } from '../db';

export const getBillingAndInvoices = (req: Request, res: Response) => {
  const retailersWithCredit = db.retailers.map(r => {
    const isExceeded = r.outstandingBalance > r.creditLimit && r.creditLimit > 0;
    return {
      ...r,
      isCreditExceeded: isExceeded,
      availableCredit: Math.max(0, r.creditLimit - r.outstandingBalance)
    };
  });

  const invoices = [
    { id: 'INV-8801', orderId: 'PO-2214', retailerName: 'Sri Krishna Stores', amount: 12400, agingBucket: '0-30 days', status: 'paid', dueDate: '2026-08-15' },
    { id: 'INV-8790', orderId: 'PO-2210', retailerName: 'Venkatesh Enterprises', amount: 34600, agingBucket: '0-30 days', status: 'pending', dueDate: '2026-08-10' },
    { id: 'INV-8750', orderId: 'PO-2200', retailerName: 'Raghav Agencies', amount: 21500, agingBucket: '30-60 days', status: 'overdue', dueDate: '2026-06-25' },
    { id: 'INV-8610', orderId: 'PO-2150', retailerName: 'Raghav Agencies', amount: 21000, agingBucket: '60+ days', status: 'bad_debt', dueDate: '2026-05-10' },
  ];

  res.json({
    retailersCreditLedger: retailersWithCredit,
    invoices
  });
};

export const getProfitAndLoss = (req: Request, res: Response) => {
  const currentMonthSnapshot = {
    revenue: 485000,
    costOfGoods: 378000,
    grossMargin: 107000,
    grossMarginPercent: '22.06%',
    flaggedBadDebt: 21000,
    netProfit: 86000
  };

  const sixMonthHistory = [
    { month: 'Mar 2026', revenue: 410000, cost: 320000, margin: 90000 },
    { month: 'Apr 2026', revenue: 445000, cost: 345000, margin: 100000 },
    { month: 'May 2026', revenue: 430000, cost: 338000, margin: 92000 },
    { month: 'Jun 2026', revenue: 460000, cost: 358000, margin: 102000 },
    { month: 'Jul 2026', revenue: 472000, cost: 367000, margin: 105000 },
    { month: 'Aug 2026 (Est)', revenue: 485000, cost: 378000, margin: 107000 },
  ];

  res.json({
    snapshot: currentMonthSnapshot,
    monthlyHistory: sixMonthHistory
  });
};
