import { Order, db } from '../db';

export type AllocationStrategy = 'priority-weighted' | 'pro-rata';

export interface AllocationResult {
  sku: string;
  totalAvailableStock: number;
  strategyUsed: AllocationStrategy;
  allocations: {
    orderId: string;
    retailerName: string;
    requestedQty: number;
    allocatedQty: number;
    fulfillmentRate: string;
  }[];
}

export class AllocationEngine {
  public static allocateScarceStock(sku: string, strategy: AllocationStrategy = 'priority-weighted'): AllocationResult {
    const product = db.products.find(p => p.sku === sku);
    const availableStock = product ? product.currentStock : 0;

    // Find orders requesting this SKU
    const pendingOrders = db.orders.filter(o => 
      o.status === 'placed' || o.status === 'payment_check' || o.status === 'held'
    );

    const requests = pendingOrders.map(order => {
      const item = order.items.find(i => i.sku === sku);
      const retailer = db.retailers.find(r => r.id === order.retailerId);
      
      // Priority weight tier calculation
      let tierWeight = 1.0;
      if (retailer?.tier === 'platinum') tierWeight = 2.5;
      else if (retailer?.tier === 'gold') tierWeight = 1.8;
      else if (retailer?.tier === 'silver') tierWeight = 1.2;

      return {
        order,
        retailer,
        requestedQty: item ? item.requestedQty : 0,
        tierWeight,
        orderAgeMinutes: (Date.now() - new Date(order.createdAt).getTime()) / 60000
      };
    }).filter(r => r.requestedQty > 0);

    let remainingStock = availableStock;
    const allocations: AllocationResult['allocations'] = [];

    if (strategy === 'priority-weighted') {
      // Sort by priority weight DESC, then order age DESC
      requests.sort((a, b) => (b.tierWeight * b.orderAgeMinutes) - (a.tierWeight * a.orderAgeMinutes));

      for (const req of requests) {
        const allocated = Math.min(remainingStock, req.requestedQty);
        remainingStock -= allocated;
        allocations.push({
          orderId: req.order.id,
          retailerName: req.order.retailerName,
          requestedQty: req.requestedQty,
          allocatedQty: allocated,
          fulfillmentRate: `${Math.round((allocated / req.requestedQty) * 100)}%`
        });
      }
    } else {
      // Pro-rata allocation
      const totalRequested = requests.reduce((sum, r) => sum + r.requestedQty, 0);
      const ratio = totalRequested > 0 ? Math.min(1.0, availableStock / totalRequested) : 0;

      for (const req of requests) {
        const allocated = Math.min(req.requestedQty, Math.floor(req.requestedQty * ratio));
        allocations.push({
          orderId: req.order.id,
          retailerName: req.order.retailerName,
          requestedQty: req.requestedQty,
          allocatedQty: allocated,
          fulfillmentRate: `${Math.round((allocated / req.requestedQty) * 100)}%`
        });
      }
    }

    return {
      sku,
      totalAvailableStock: availableStock,
      strategyUsed: strategy,
      allocations
    };
  }
}
