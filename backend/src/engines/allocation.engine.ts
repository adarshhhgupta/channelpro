import { db } from '../db';

export type AllocationStrategy = 'priority-weighted' | 'pro-rata';

export interface AllocationCandidate {
  orderId: string;
  retailerName: string;
  retailerTier?: string;
  createdAt: string;
  requestedQty: number;
}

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

export function getTierWeight(tier?: string): number {
  if (tier === 'platinum') return 2.5;
  if (tier === 'gold') return 1.8;
  if (tier === 'silver') return 1.2;
  return 1.0;
}

/**
 * Pure scarce-stock allocation calculation fed by repository data.
 */
export function computeScarceAllocation(
  sku: string,
  availableStock: number,
  candidates: AllocationCandidate[],
  strategy: AllocationStrategy = 'priority-weighted',
  nowMs: number = Date.now()
): AllocationResult {
  const weighted = candidates
    .filter((c) => c.requestedQty > 0)
    .map((c) => {
      const ageMinutes = Math.max(0.01, (nowMs - new Date(c.createdAt).getTime()) / 60000);
      return {
        ...c,
        tierWeight: getTierWeight(c.retailerTier),
        orderAgeMinutes: ageMinutes,
      };
    });

  let remainingStock = Math.max(0, availableStock);
  const allocations: AllocationResult['allocations'] = [];

  if (strategy === 'priority-weighted') {
    weighted.sort((a, b) => b.tierWeight * b.orderAgeMinutes - a.tierWeight * a.orderAgeMinutes);

    for (const req of weighted) {
      const allocated = Math.min(remainingStock, req.requestedQty);
      remainingStock -= allocated;
      allocations.push({
        orderId: req.orderId,
        retailerName: req.retailerName,
        requestedQty: req.requestedQty,
        allocatedQty: allocated,
        fulfillmentRate: `${Math.round((allocated / req.requestedQty) * 100)}%`,
      });
    }
  } else {
    const totalRequested = weighted.reduce((sum, r) => sum + r.requestedQty, 0);
    const ratio = totalRequested > 0 ? Math.min(1.0, remainingStock / totalRequested) : 0;

    for (const req of weighted) {
      const allocated = Math.min(req.requestedQty, Math.floor(req.requestedQty * ratio));
      allocations.push({
        orderId: req.orderId,
        retailerName: req.retailerName,
        requestedQty: req.requestedQty,
        allocatedQty: allocated,
        fulfillmentRate: `${Math.round((allocated / req.requestedQty) * 100)}%`,
      });
    }
  }

  return {
    sku,
    totalAvailableStock: availableStock,
    strategyUsed: strategy,
    allocations,
  };
}

export class AllocationEngine {
  public static allocateScarceStock(
    sku: string,
    strategy: AllocationStrategy = 'priority-weighted'
  ): AllocationResult {
    const product = db.products.find((p) => p.sku === sku);
    const availableStock = product ? product.currentStock : 0;

    const pendingOrders = db.orders.filter(
      (o) => o.status === 'placed' || o.status === 'payment_check' || o.status === 'held'
    );

    const candidates: AllocationCandidate[] = [];
    for (const order of pendingOrders) {
      const item = order.items.find((i) => i.sku === sku);
      if (!item || item.requestedQty <= 0) continue;
      const retailer = db.retailers.find((r) => r.id === order.retailerId);
      candidates.push({
        orderId: order.id,
        retailerName: order.retailerName,
        retailerTier: retailer?.tier,
        createdAt: order.createdAt,
        requestedQty: item.requestedQty,
      });
    }

    return computeScarceAllocation(sku, availableStock, candidates, strategy);
  }
}
