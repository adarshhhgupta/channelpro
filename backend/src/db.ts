export type UserRole = 'distributor' | 'retailer' | 'warehouse_staff' | 'manufacturer';

export interface UserRecord {
  id: string;
  name: string;
  email: string;
  passwordHash: string;
  role: UserRole;
  retailerId?: string;
  manufacturerId?: string;
  isDemo: boolean;
}

export interface Retailer {
  id: string;
  name: string;
  contactName: string;
  phone: string;
  city: string;
  paymentMode: 'prepaid-only' | 'credit-limit' | 'cash-on-delivery';
  creditLimit: number;
  outstandingBalance: number;
  tier: string;
}

export interface Product {
  sku: string;
  name: string;
  category: string;
  manufacturerId: string;
  unitPrice: number;
  costPrice: number;
  reorderPoint: number;
  safetyStock: number;
  unitOfMeasure: string;
  currentStock: number;
}

export interface StockMovement {
  id: string;
  sku: string;
  type: 'IN' | 'OUT';
  delta: number;
  balanceAfter: number;
  referenceType: 'goods_receipt' | 'order' | 'adjustment' | 'rma_return';
  referenceId: string;
  referenceLabel: string;
  createdAt: string;
}

export interface Order {
  id: string;
  retailerId: string;
  retailerName: string;
  status: 'placed' | 'payment_check' | 'held' | 'approved' | 'dispatched' | 'delivered';
  paymentMode: string;
  totalAmount: number;
  holdReason?: string;
  createdAt: string;
  items: { sku: string; requestedQty: number; allocatedQty: number; unitPrice: number }[];
}

export interface GoodsReceipt {
  id: string;
  poId: string;
  manufacturerName: string;
  sku: string;
  orderedQty: number;
  receivedQty: number;
  discrepancy: number;
  status: 'pending' | 'verified' | 'discrepancy_flagged';
  verifiedBy?: string;
  receivedDate: string;
}

export interface ExceptionRequest {
  id: string;
  orderId: string;
  retailerId: string;
  retailerName: string;
  requestedBy: string;
  reason: string;
  amount: number;
  status: 'pending' | 'approved' | 'declined';
  approvedBy?: string;
  approvedAt?: string;
  createdAt: string;
}

export interface ReturnRequest {
  id: string;
  retailerId: string;
  retailerName: string;
  sku: string;
  quantity: number;
  reason: string;
  status: 'reported' | 'verified' | 'batched' | 'shipped' | 'credited';
  reportedDate: string;
}

class InMemoryStore {
  retailers: Retailer[] = [
    { id: 'ret_01', name: 'Sri Krishna Stores', contactName: 'Krishna Kumar', phone: '+91 98450 12345', city: 'Bengaluru', paymentMode: 'credit-limit', creditLimit: 80000, outstandingBalance: 12400, tier: 'gold' },
    { id: 'ret_02', name: 'New Milan Traders', contactName: 'Sunil Milan', phone: '+91 98450 23456', city: 'Mysuru', paymentMode: 'prepaid-only', creditLimit: 0, outstandingBalance: 0, tier: 'silver' },
    { id: 'ret_03', name: 'Raghav Agencies', contactName: 'Raghavendra Rao', phone: '+91 98450 34567', city: 'Bengaluru', paymentMode: 'credit-limit', creditLimit: 50000, outstandingBalance: 38600, tier: 'bronze' },
    { id: 'ret_04', name: 'Venkatesh Enterprises', contactName: 'Venkatesh Babu', phone: '+91 98450 45678', city: 'Hubballi', paymentMode: 'credit-limit', creditLimit: 120000, outstandingBalance: 34600, tier: 'platinum' },
    { id: 'ret_05', name: 'Annapurna Bazaar', contactName: 'Annapurna Devi', phone: '+91 98450 56789', city: 'Belagavi', paymentMode: 'cash-on-delivery', creditLimit: 0, outstandingBalance: 0, tier: 'silver' },
  ];

  products: Product[] = [
    { sku: 'GC-SOAP-75G', name: 'Cinthol Original Soap 75g (Pack of 4)', category: 'Personal Care', manufacturerId: 'mfg_01', unitPrice: 140, costPrice: 112, reorderPoint: 120, safetyStock: 30, unitOfMeasure: 'Packs', currentStock: 180 },
    { sku: 'GC-HIT-400ML', name: 'Godrej Kala HIT Mosquito Spray 400ml', category: 'Household', manufacturerId: 'mfg_01', unitPrice: 230, costPrice: 184, reorderPoint: 80, safetyStock: 20, unitOfMeasure: 'Cans', currentStock: 45 },
    { sku: 'CH-ORSL-200ML', name: 'Cipla ORS Apple Flavor 200ml Liquid', category: 'Health and Wellness', manufacturerId: 'mfg_02', unitPrice: 35, costPrice: 26.5, reorderPoint: 250, safetyStock: 50, unitOfMeasure: 'Tetrapacks', currentStock: 320 },
    { sku: 'CH-NICO-4MG', name: 'Nicotex Mint Chewing Gum 4mg (9s)', category: 'Health and Wellness', manufacturerId: 'mfg_02', unitPrice: 110, costPrice: 85, reorderPoint: 40, safetyStock: 10, unitOfMeasure: 'Strips', currentStock: 25 },
    { sku: 'DB-HONEY-500G', name: 'Dabur 100% Pure Honey 500g Squeeze Bottle', category: 'Packaged Foods', manufacturerId: 'mfg_03', unitPrice: 245, costPrice: 196, reorderPoint: 60, safetyStock: 15, unitOfMeasure: 'Jars', currentStock: 95 },
  ];

  stockMovements: StockMovement[] = [
    { id: 'sm_01', sku: 'GC-SOAP-75G', type: 'IN', delta: 300, balanceAfter: 300, referenceType: 'goods_receipt', referenceId: 'gr_1001', referenceLabel: 'Inbound PO-901 Godrej', createdAt: new Date(Date.now() - 15 * 86400000).toISOString() },
    { id: 'sm_02', sku: 'GC-SOAP-75G', type: 'OUT', delta: -120, balanceAfter: 180, referenceType: 'order', referenceId: 'PO-2214', referenceLabel: 'Order Sri Krishna Stores', createdAt: new Date(Date.now() - 2 * 86400000).toISOString() },
    { id: 'sm_03', sku: 'GC-HIT-400ML', type: 'IN', delta: 100, balanceAfter: 100, referenceType: 'goods_receipt', referenceId: 'gr_1002', referenceLabel: 'Inbound PO-902 Godrej', createdAt: new Date(Date.now() - 65 * 86400000).toISOString() },
    { id: 'sm_04', sku: 'GC-HIT-400ML', type: 'OUT', delta: -55, balanceAfter: 45, referenceType: 'order', referenceId: 'PO-2210', referenceLabel: 'Order Venkatesh Enterprises', createdAt: new Date(Date.now() - 40 * 86400000).toISOString() },
    { id: 'sm_05', sku: 'CH-NICO-4MG', type: 'IN', delta: 50, balanceAfter: 50, referenceType: 'goods_receipt', referenceId: 'gr_1004', referenceLabel: 'Inbound PO-904 Cipla', createdAt: new Date(Date.now() - 20 * 86400000).toISOString() },
    { id: 'sm_06', sku: 'CH-NICO-4MG', type: 'OUT', delta: -25, balanceAfter: 25, referenceType: 'order', referenceId: 'PO-2212', referenceLabel: 'Order Raghav Agencies', createdAt: new Date(Date.now() - 5 * 86400000).toISOString() },
  ];

  orders: Order[] = [
    { id: 'PO-2214', retailerId: 'ret_01', retailerName: 'Sri Krishna Stores', status: 'approved', paymentMode: 'credit-limit', totalAmount: 12400, createdAt: new Date(Date.now() - 2 * 86400000).toISOString(), items: [{ sku: 'GC-SOAP-75G', requestedQty: 80, allocatedQty: 80, unitPrice: 140 }] },
    { id: 'PO-2215', retailerId: 'ret_02', retailerName: 'New Milan Traders', status: 'held', paymentMode: 'prepaid-only', totalAmount: 8150, holdReason: 'Prepaid terms: Awaiting payment confirmation', createdAt: new Date(Date.now() - 86400000).toISOString(), items: [{ sku: 'CH-ORSL-200ML', requestedQty: 200, allocatedQty: 0, unitPrice: 35 }] },
    { id: 'PO-2216', retailerId: 'ret_03', retailerName: 'Raghav Agencies', status: 'held', paymentMode: 'credit-limit', totalAmount: 21000, holdReason: 'Credit Limit Exceeded (Limit: ₹50,000, Outstanding: ₹38,600)', createdAt: new Date(Date.now() - 14400000).toISOString(), items: [{ sku: 'DB-HONEY-500G', requestedQty: 80, allocatedQty: 0, unitPrice: 245 }] },
    { id: 'PO-2217', retailerId: 'ret_04', retailerName: 'Venkatesh Enterprises', status: 'approved', paymentMode: 'credit-limit', totalAmount: 34600, createdAt: new Date(Date.now() - 86400000).toISOString(), items: [{ sku: 'GC-HIT-400ML', requestedQty: 140, allocatedQty: 140, unitPrice: 230 }] },
    { id: 'PO-2218', retailerId: 'ret_05', retailerName: 'Annapurna Bazaar', status: 'placed', paymentMode: 'cash-on-delivery', totalAmount: 6300, createdAt: new Date(Date.now() - 1800000).toISOString(), items: [{ sku: 'CH-ORSL-200ML', requestedQty: 180, allocatedQty: 180, unitPrice: 35 }] },
  ];

  goodsReceipts: GoodsReceipt[] = [
    { id: 'gr_1001', poId: 'PO-MFG-901', manufacturerName: 'Cipla Health Ltd', sku: 'CH-NICO-4MG', orderedQty: 100, receivedQty: 100, discrepancy: 0, status: 'verified', verifiedBy: 'Warehouse Manager Ramesh', receivedDate: new Date(Date.now() - 86400000).toISOString() },
    { id: 'gr_1002', poId: 'PO-MFG-902', manufacturerName: 'Godrej Consumer Products', sku: 'GC-SOAP-75G', orderedQty: 200, receivedQty: 185, discrepancy: -15, status: 'pending', receivedDate: new Date().toISOString() },
  ];

  exceptions: ExceptionRequest[] = [
    { id: 'EX-401', orderId: 'PO-2216', retailerId: 'ret_03', retailerName: 'Raghav Agencies', requestedBy: 'Raghavendra Rao (Retailer)', reason: '4-year loyal retailer, bank RTGS transfer initiated — transaction ID TXN998241', amount: 21000, status: 'pending', createdAt: new Date(Date.now() - 7200000).toISOString() },
  ];

  returnRequests: ReturnRequest[] = [
    { id: 'RMA-101', retailerId: 'ret_01', retailerName: 'Sri Krishna Stores', sku: 'GC-SOAP-75G', quantity: 12, reason: 'Crushed outer packaging during transit', status: 'verified', reportedDate: new Date(Date.now() - 3 * 86400000).toISOString() },
    { id: 'RMA-102', retailerId: 'ret_04', retailerName: 'Venkatesh Enterprises', sku: 'GC-HIT-400ML', quantity: 5, reason: 'Faulty nozzle spray mechanism', status: 'batched', reportedDate: new Date(Date.now() - 5 * 86400000).toISOString() },
  ];

  // DEMO-ONLY accounts matching database/seed.sql
  users: UserRecord[] = [
    { id: 'usr_dist_01', name: 'Shree Ganesh Distributor (DEMO)', email: 'distributor@channelpro.demo', passwordHash: '$2b$10$QkpUlfjsj3u/neleVZRkBeBHrhJ/YtB0mx/W20S7T4bS4B3Ns0tye', role: 'distributor', isDemo: true },
    { id: 'usr_ret_01', name: 'Sri Krishna Stores (DEMO)', email: 'retailer@channelpro.demo', passwordHash: '$2b$10$qTmLsIydnDQsblwK2iCD3u1ZsXjy6VJExqRGphJ6LSRDnrsIg4O0S', role: 'retailer', retailerId: 'ret_01', isDemo: true },
    { id: 'usr_wh_01', name: 'Central Depot Warehouse (DEMO)', email: 'warehouse@channelpro.demo', passwordHash: '$2b$10$5EN3LhtnqmR/nqOl/uXvjOjDXdOV/CyPZQ91Yt8.yjWV6eF7W92wW', role: 'warehouse_staff', isDemo: true },
    { id: 'usr_mfg_01', name: 'Godrej Consumer Products (DEMO)', email: 'manufacturer@channelpro.demo', passwordHash: '$2b$10$ogTf27SSiZYE0yHa.x09nuUPububtTwbRSmbWSelUaftJXkP2Lhwa', role: 'manufacturer', manufacturerId: 'mfg_01', isDemo: true },
  ];
}

export const db = new InMemoryStore();
