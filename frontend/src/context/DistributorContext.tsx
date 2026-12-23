import React, { createContext, useContext, useEffect, useRef, useState, ReactNode } from 'react';
import {
  api,
  ApiRole,
  demoLogin,
  wakeAndCheckHealth,
} from '../lib/api';

export interface Retailer {
  id: string;
  code: string;
  name: string;
  mode: 'credit' | 'prepaid' | 'cod';
  creditLimit: number;
  outstanding: number;
  address: string;
  gstin: string;
}

export interface Product {
  sku: string;
  name: string;
  price: number;
  onHand: number;
  reorder: number;
  manufacturer: string;
  hsn: string;
}

export interface Staff {
  id: string;
  name: string;
  role: 'Picker' | 'Verifier' | 'Delivery';
}

export interface Movement {
  id: string;
  sku: string;
  type: 'in' | 'out';
  delta: number;
  balance: number;
  who: string;
  date: string;
}

export interface Order {
  id: string;
  retailerId: string;
  sku: string;
  qty: number;
  amount: number;
  status: 'cleared' | 'held' | 'blocked' | 'dispatched' | 'delivered';
  gate: [string, string, string];
  heldReason: string | null;
  assignedStaff: string | null;
}

export interface Invoice {
  id: string;
  orderId: string;
  retailerId: string;
  amount: number;
  status: 'unpaid' | 'paid';
  date: string;
  dueDate: string;
}

export interface ExceptionRequest {
  id: string;
  orderId: string;
  reason: string;
  status: 'pending' | 'approved' | 'declined';
}

export interface PurchaseOrder {
  id: string;
  manufacturer: string;
  sku: string;
  orderedQty: number;
  status: 'transit' | 'arrived' | 'received';
}

export interface DamageReturn {
  id: string;
  retailerId: string;
  sku: string;
  qty: number;
  reason: string;
  status: 'reported' | 'verified' | 'batched' | 'shipped';
  manufacturer: string;
  batchId: string | null;
}

export interface ReturnBatch {
  id: string;
  manufacturer: string;
  returnIds: string[];
  status: 'open' | 'shipped';
  creditAmount: number;
}

export interface StaffTask {
  id: string;
  staffId: string;
  description: string;
  status: 'assigned' | 'done';
}

interface DistributorContextType {
  retailers: Retailer[];
  products: Product[];
  staff: Staff[];
  movements: Movement[];
  orders: Order[];
  invoices: Invoice[];
  exceptions: ExceptionRequest[];
  pos: PurchaseOrder[];
  returns: DamageReturn[];
  returnBatches: ReturnBatch[];
  tasks: StaffTask[];
  toastMessage: string | null;
  selectedLedgerSku: string;
  dataMode: 'live' | 'demo';
  isWakingServer: boolean;
  setSelectedLedgerSku: (sku: string) => void;
  showToast: (msg: string) => void;
  placeOrder: (retailerId: string, sku: string, qty: number, demoAmountOverride?: number) => void;
  requestException: (orderId: string, reason: string) => void;
  decideException: (exId: string, decision: 'approved' | 'declined') => void;
  /** The owner lets a held or blocked order go, whatever the gate said. */
  approveAnyway: (orderId: string) => void;
  /** Orders stock from the product's manufacturer. On the server the forecast decides how much. */
  orderStock: (sku: string, qty: number) => void;
  /** Sample data only: a truck on the road reaches the gate. */
  truckArrives: (poId: string) => void;
  assignDelivery: (orderId: string, staffId: string) => void;
  markDelivered: (orderId: string) => void;
  addStockManually: (sku: string, qty: number, note: string) => void;
  receivePO: (poId: string) => void;
  logReturn: (retailerId: string, sku: string, qty: number, reason: string) => void;
  verifyReturn: (id: string) => void;
  batchReturns: (manufacturer: string) => void;
  shipBatch: (batchId: string) => void;
  assignTask: (staffId: string, description: string) => void;
  completeTask: (taskId: string) => void;
  payInvoice: (invId: string) => void;
  refreshFromBackend: () => Promise<void>;
  findProduct: (sku: string) => Product | undefined;
  findRetailer: (id: string) => Retailer | undefined;
  findStaff: (id: string) => Staff | undefined;
}

const DistributorContext = createContext<DistributorContextType | undefined>(undefined);

const MFG_NAME_BY_ID: Record<string, string> = {
  mfg_01: 'Godrej Consumer Products Ltd',
  mfg_02: 'Cipla Health Ltd',
  mfg_03: 'Dabur India Ltd',
};

const MFG_ID_BY_NAME: Record<string, string> = {
  'Godrej Consumer Products Ltd': 'mfg_01',
  'Cipla Health Ltd': 'mfg_02',
  'Dabur India Ltd': 'mfg_03',
};

const initialRetailers: Retailer[] = [
  { id: 'RET-01', code: 'SK', name: 'Sri Krishna Stores', mode: 'credit', creditLimit: 80000, outstanding: 12400, address: '12 Avenue Road, Chickpet, Bengaluru, KA 560053', gstin: '29AACPS1234F1Z2' },
  { id: 'RET-02', code: 'NM', name: 'New Milan Traders', mode: 'prepaid', creditLimit: 0, outstanding: 0, address: '45 Commercial Street, Bengaluru, KA 560001', gstin: '29AAGCN5678H1Z9' },
  { id: 'RET-03', code: 'RA', name: 'Raghav Agencies', mode: 'credit', creditLimit: 50000, outstanding: 38600, address: '7 KR Market Road, Bengaluru, KA 560002', gstin: '29AAMFR4321K1Z6' },
  { id: 'RET-04', code: 'VE', name: 'Venkatesh Enterprises', mode: 'credit', creditLimit: 120000, outstanding: 34600, address: '22 Malleshwaram Main Rd, Bengaluru, KA 560003', gstin: '29AAJCV8765M1Z3' },
  { id: 'RET-05', code: 'AB', name: 'Annapurna Bazaar', mode: 'cod', creditLimit: 0, outstanding: 0, address: '3 Jayanagar 4th Block, Bengaluru, KA 560011', gstin: '29AAKCA2468P1Z7' },
];

const initialProducts: Product[] = [
  { sku: 'SKU-RC-005', name: 'Basmati Rice 5kg', price: 620, onHand: 42, reorder: 60, manufacturer: 'Amul Distribution Co.', hsn: '1006' },
  { sku: 'SKU-CO-012', name: 'Cooking Oil 1L', price: 142, onHand: 310, reorder: 150, manufacturer: 'Amul Distribution Co.', hsn: '1512' },
  { sku: 'SKU-DT-021', name: 'Detergent Powder 1kg', price: 98, onHand: 180, reorder: 120, manufacturer: 'Sunrise Chemicals', hsn: '3402' },
  { sku: 'SKU-TP-009', name: 'Tea Powder 250g', price: 85, onHand: 96, reorder: 100, manufacturer: 'Golden Harvest Foods', hsn: '0902' },
];

const initialStaff: Staff[] = [
  { id: 'ST-01', name: 'Manoj Kumar', role: 'Picker' },
  { id: 'ST-02', name: 'Divya R.', role: 'Verifier' },
  { id: 'ST-03', name: 'Irfan Sheikh', role: 'Delivery' },
  { id: 'ST-04', name: 'Ravi Kumar', role: 'Delivery' },
];

const initialPOs: PurchaseOrder[] = [
  { id: 'PO-MF-118', manufacturer: 'Amul Distribution Co.', sku: 'SKU-RC-005', orderedQty: 120, status: 'transit' },
  { id: 'PO-MF-119', manufacturer: 'Golden Harvest Foods', sku: 'SKU-TP-009', orderedQty: 200, status: 'arrived' },
];

/* A morning in progress, so every screen has something on it. The shops' outstanding above includes these bills. */
const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
const passed: Order['gate'] = ['done', 'done', 'done'];
const initialOrders: Order[] = [
  { id: 'PO-2221', retailerId: 'RET-02', sku: 'SKU-CO-012', qty: 60, amount: 8520, status: 'held', gate: ['done', 'current', ''], heldReason: 'Prepaid retailer — payment not yet received', assignedStaff: null },
  { id: 'PO-2220', retailerId: 'RET-03', sku: 'SKU-RC-005', qty: 24, amount: 14880, status: 'blocked', gate: ['done', 'blocked', ''], heldReason: 'Over credit limit (₹3,480 above ₹50,000)', assignedStaff: null },
  { id: 'PO-2219', retailerId: 'RET-01', sku: 'SKU-DT-021', qty: 40, amount: 3920, status: 'cleared', gate: passed, heldReason: null, assignedStaff: null },
  { id: 'PO-2218', retailerId: 'RET-05', sku: 'SKU-TP-009', qty: 30, amount: 2550, status: 'cleared', gate: passed, heldReason: null, assignedStaff: null },
  { id: 'PO-2217', retailerId: 'RET-04', sku: 'SKU-CO-012', qty: 80, amount: 11360, status: 'dispatched', gate: passed, heldReason: null, assignedStaff: 'ST-04' },
  { id: 'PO-2216', retailerId: 'RET-01', sku: 'SKU-RC-005', qty: 10, amount: 6200, status: 'delivered', gate: passed, heldReason: null, assignedStaff: 'ST-03' },
  { id: 'PO-2215', retailerId: 'RET-05', sku: 'SKU-DT-021', qty: 25, amount: 2450, status: 'delivered', gate: passed, heldReason: null, assignedStaff: 'ST-04' },
];
const initialInvoices: Invoice[] = initialOrders
  .filter((o) => o.status !== 'blocked')
  .map((o, i) => ({ id: `INV-${1045 - i}`, orderId: o.id, retailerId: o.retailerId, amount: o.amount, status: o.id === 'PO-2215' ? 'paid' : 'unpaid', date: day(0), dueDate: day(15) }));
const initialExceptions: ExceptionRequest[] = [
  { id: 'EX-PO-2220', orderId: 'PO-2220', reason: 'Has paid on time for two years. Cheque promised for Monday.', status: 'pending' },
];
const initialReturns: DamageReturn[] = [
  { id: 'RM-1', retailerId: 'RET-01', sku: 'SKU-DT-021', qty: 6, reason: 'Packets torn in transit', status: 'reported', manufacturer: 'Sunrise Chemicals', batchId: null },
];
const initialTasks: StaffTask[] = [
  { id: 'TSK-1', staffId: 'ST-01', description: 'Pick 40 Detergent Powder for PO-2219', status: 'assigned' },
  { id: 'TSK-2', staffId: 'ST-02', description: 'Count the Basmati Rice rack', status: 'assigned' },
];
const initialMovements: Movement[] = [
  { id: 'MOV-3', sku: 'SKU-CO-012', type: 'out', delta: 80, balance: 310, who: 'Order PO-2217 · Venkatesh Enterprises', date: '09:42 am' },
  { id: 'MOV-2', sku: 'SKU-RC-005', type: 'out', delta: 10, balance: 42, who: 'Order PO-2216 · Sri Krishna Stores', date: '09:10 am' },
  { id: 'MOV-1', sku: 'SKU-DT-021', type: 'out', delta: 25, balance: 180, who: 'Order PO-2215 · Annapurna Bazaar', date: '08:55 am' },
];

export const DistributorProvider: React.FC<{ activeRole: ApiRole; children: ReactNode }> = ({
  activeRole,
  children,
}) => {
  const [retailers, setRetailers] = useState<Retailer[]>(initialRetailers);
  const [products, setProducts] = useState<Product[]>(initialProducts);
  const [staff] = useState<Staff[]>(initialStaff);
  const [movements, setMovements] = useState<Movement[]>(initialMovements);
  const [orders, setOrders] = useState<Order[]>(initialOrders);
  const [invoices, setInvoices] = useState<Invoice[]>(initialInvoices);
  const [exceptions, setExceptions] = useState<ExceptionRequest[]>(initialExceptions);
  const [pos, setPos] = useState<PurchaseOrder[]>(initialPOs);
  const [returns, setReturns] = useState<DamageReturn[]>(initialReturns);
  const [returnBatches, setReturnBatches] = useState<ReturnBatch[]>([]);
  const [tasks, setTasks] = useState<StaffTask[]>(initialTasks);
  const [selectedLedgerSku, setSelectedLedgerSku] = useState<string>('SKU-RC-005');
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [rawDataMode, setDataMode] = useState<'live' | 'demo'>('demo');
  // Role whose API token is currently active. Until it matches activeRole after a
  // role switch, everything behaves as demo so no screen calls the API with a stale token.
  const [authRole, setAuthRole] = useState<ApiRole | null>(null);
  const dataMode: 'live' | 'demo' = rawDataMode === 'live' && authRole === activeRole ? 'live' : 'demo';
  const [isWakingServer, setIsWakingServer] = useState<boolean>(false);
  // Staff assignment is a UI-side note; order status itself is persisted via the API.
  const deliveryAssignments = useRef<Record<string, string>>({});

  const [orderSeq, setOrderSeq] = useState(2222);
  const [poSeq, setPoSeq] = useState(120);
  const [invSeq, setInvSeq] = useState(1046);
  const [retSeq, setRetSeq] = useState(2);
  const [batchSeq, setBatchSeq] = useState(1);
  const [taskSeq, setTaskSeq] = useState(3);
  const [moveSeq, setMoveSeq] = useState(4);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage((prev) => (prev === msg ? null : prev));
    }, 3200);
  };

  const hydrateFromBackend = async () => {
    const [prodRes, ordRes, billRes, exRes, grRes, ledRes, retRes, batchRes] = await Promise.all([
      api.getProducts(),
      // Manufacturers may not list retailer orders; treat a 403 as "no orders" for that role.
      api.getOrders().catch(() => ({ orders: [] })),
      api.getBilling().catch(() => null),
      api.getExceptions().catch(() => ({ exceptions: [] })),
      api.getGoodsReceipts().catch(() => ({ receipts: [] })),
      api.getStockLedger().catch(() => ({ movements: [] })),
      api.getReturns().catch(() => ({ returnRequests: [] })),
      api.getReturnBatches().catch(() => ({ returnBatches: [] })),
    ]);

    const mappedProducts: Product[] = prodRes.products.map((p) => ({
      sku: p.sku,
      name: p.name,
      price: p.unitPrice,
      onHand: p.currentStock,
      reorder: p.reorderPoint,
      manufacturer: MFG_NAME_BY_ID[p.manufacturerId] || p.manufacturerId,
      hsn: '3004',
    }));
    if (mappedProducts.length > 0) {
      setProducts(mappedProducts);
      setSelectedLedgerSku((prev) =>
        mappedProducts.some((p) => p.sku === prev) ? prev : mappedProducts[0].sku
      );
    }

    if (billRes) {
      const mappedRetailers: Retailer[] = billRes.retailersCreditLedger.map((r) => ({
        id: r.id,
        code: r.name
          .split(' ')
          .slice(0, 2)
          .map((w) => w[0])
          .join('')
          .toUpperCase(),
        name: r.name,
        mode:
          r.paymentMode === 'prepaid-only'
            ? 'prepaid'
            : r.paymentMode === 'cash-on-delivery'
            ? 'cod'
            : 'credit',
        creditLimit: r.creditLimit,
        outstanding: r.outstandingBalance,
        address: r.city ? `${r.city}, Karnataka` : 'Bengaluru, Karnataka',
        gstin: '29AABCS9876E1Z4',
      }));
      setRetailers(mappedRetailers);

      const mappedInvoices: Invoice[] = billRes.invoices.map((inv) => {
        const retMatch = mappedRetailers.find(
          (r) => r.id === inv.retailerId || r.name === inv.retailerName
        );
        return {
          id: inv.id,
          orderId: inv.orderId,
          retailerId: retMatch?.id || inv.retailerId || '',
          amount: inv.amount,
          status: inv.status === 'paid' ? 'paid' : 'unpaid',
          date: inv.dueDate,
          dueDate: inv.dueDate,
        };
      });
      setInvoices(mappedInvoices);
    }

    const mappedOrders: Order[] = ordRes.orders.map((o) => {
      const isCreditBlocked = o.status === 'held' && Boolean(o.holdReason?.includes('Credit Limit'));
      const uiStatus: Order['status'] = isCreditBlocked
        ? 'blocked'
        : o.status === 'approved' || o.status === 'placed'
        ? 'cleared'
        : o.status === 'payment_check'
        ? 'held'
        : o.status;
      const gate: [string, string, string] =
        uiStatus === 'cleared' || uiStatus === 'dispatched' || uiStatus === 'delivered'
          ? ['done', 'done', 'done']
          : uiStatus === 'blocked'
          ? ['done', 'blocked', '']
          : ['done', 'current', ''];
      return {
        id: o.id,
        retailerId: o.retailerId,
        sku: o.items[0]?.sku || mappedProducts[0]?.sku || '',
        qty: o.items[0]?.requestedQty || 1,
        amount: o.totalAmount,
        status: uiStatus,
        gate,
        heldReason: o.holdReason || null,
        assignedStaff: deliveryAssignments.current[o.id] || null,
      };
    });
    setOrders(mappedOrders);

    setExceptions(
      exRes.exceptions.map((e) => ({
        id: e.id,
        orderId: e.orderId,
        reason: e.reason,
        status: e.status,
      }))
    );

    setPos(
      grRes.receipts.map((gr) => ({
        id: gr.id,
        manufacturer: gr.manufacturerName,
        sku: gr.sku,
        orderedQty: gr.orderedQty,
        status: gr.status === 'pending' ? 'arrived' : 'received',
      }))
    );

    setMovements(
      ledRes.movements.map((m) => ({
        id: m.id,
        sku: m.sku,
        type: m.type === 'IN' ? 'in' : 'out',
        delta: Math.abs(m.delta),
        balance: m.balanceAfter,
        who: m.referenceLabel || m.referenceId,
        date: new Date(m.createdAt).toLocaleTimeString('en-IN', {
          hour: '2-digit',
          minute: '2-digit',
        }),
      }))
    );

    setReturns(
      retRes.returnRequests.map((r) => {
        const prod = mappedProducts.find((p) => p.sku === r.sku);
        return {
          id: r.id,
          retailerId: r.retailerId,
          sku: r.sku,
          qty: r.quantity,
          reason: r.reason,
          status: r.status === 'credited' ? 'shipped' : r.status,
          manufacturer: prod?.manufacturer || '',
          batchId: null,
        };
      })
    );

    setReturnBatches(
      batchRes.returnBatches.map((b) => ({
        id: b.id,
        manufacturer: b.manufacturerName,
        returnIds: [],
        status: b.status === 'open' ? 'open' : 'shipped',
        creditAmount: b.totalValue,
      }))
    );
  };

  useEffect(() => {
    let cancelled = false;

    const bootstrap = async () => {
      const health = await wakeAndCheckHealth((waking) => {
        if (!cancelled) setIsWakingServer(waking);
      });

      if (cancelled || !health || health.status !== 'healthy' || health.store !== 'postgres') {
        if (!cancelled) setDataMode('demo');
        return;
      }

      try {
        await demoLogin(activeRole);
        // Without a single product there is nothing to work with: the sample data is more useful.
        if (!(await api.getProducts()).products.length) throw new Error('No products yet');
        await hydrateFromBackend();
        if (!cancelled) {
          setAuthRole(activeRole);
          setDataMode('live');
        }
      } catch {
        if (!cancelled) setDataMode('demo');
      }
    };

    void bootstrap();
    return () => {
      cancelled = true;
    };
  }, [activeRole]);

  const findProduct = (sku: string) => products.find((p) => p.sku === sku);
  const findRetailer = (id: string) => retailers.find((r) => r.id === id);
  const findStaff = (id: string) => staff.find((s) => s.id === id);

  const addMovement = (
    sku: string,
    type: 'in' | 'out',
    delta: number,
    who: string,
    currentOnHand: number
  ) => {
    const newMove: Movement = {
      id: `MOV-${moveSeq}`,
      sku,
      type,
      delta,
      balance: currentOnHand,
      who,
      date: new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }),
    };
    setMoveSeq((prev) => prev + 1);
    setMovements((prev) => [newMove, ...prev]);
  };

  const evaluateGate = (retailer: Retailer, amount: number) => {
    if (retailer.mode === 'cod') {
      return {
        status: 'cleared' as const,
        gate: ['done', 'done', 'done'] as [string, string, string],
        reason: null,
      };
    }
    if (retailer.mode === 'prepaid') {
      return {
        status: 'held' as const,
        gate: ['done', 'current', ''] as [string, string, string],
        reason: 'Prepaid retailer — payment not yet received',
      };
    }
    if (retailer.outstanding + amount <= retailer.creditLimit) {
      return {
        status: 'cleared' as const,
        gate: ['done', 'done', 'done'] as [string, string, string],
        reason: null,
      };
    }
    const overage = (retailer.outstanding + amount - retailer.creditLimit).toLocaleString('en-IN');
    return {
      status: 'blocked' as const,
      gate: ['done', 'blocked', ''] as [string, string, string],
      reason: `Over credit limit (₹${overage} above ₹${retailer.creditLimit.toLocaleString('en-IN')})`,
    };
  };

  const createInvoice = (orderId: string, retailerId: string, amount: number) => {
    const now = new Date();
    const due = new Date(now.getTime() + 15 * 24 * 60 * 60 * 1000);
    const newInv: Invoice = {
      id: `INV-${invSeq}`,
      orderId,
      retailerId,
      amount,
      status: 'unpaid',
      date: now.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }),
      dueDate: due.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }),
    };
    setInvSeq((prev) => prev + 1);
    setInvoices((prev) => [newInv, ...prev]);
  };

  const placeOrder = (retailerId: string, sku: string, qty: number, demoAmountOverride?: number) => {
    if (dataMode === 'live') {
      void api
        .placeOrder(retailerId, sku, qty)
        .then(async ({ order }) => {
          await hydrateFromBackend();
          showToast(`${order.id} placed (${order.status.toUpperCase()}).`);
        })
        .catch((err) => showToast(err instanceof Error ? err.message : 'Order failed'));
      return;
    }

    const retailer = findRetailer(retailerId);
    const product = findProduct(sku);
    if (!retailer || !product || qty <= 0) return;

    const amount = demoAmountOverride ?? qty * product.price;
    const gateResult = evaluateGate(retailer, amount);
    const orderId = `PO-${orderSeq}`;
    setOrderSeq((prev) => prev + 1);

    const newOrder: Order = {
      id: orderId,
      retailerId,
      sku,
      qty,
      amount,
      status: gateResult.status,
      gate: gateResult.gate,
      heldReason: gateResult.reason,
      assignedStaff: null,
    };

    setOrders((prev) => [newOrder, ...prev]);

    if (gateResult.status === 'cleared') {
      if (retailer.mode === 'credit') {
        setRetailers((prev) =>
          prev.map((r) =>
            r.id === retailerId ? { ...r, outstanding: r.outstanding + amount } : r
          )
        );
      }
      createInvoice(orderId, retailerId, amount);
      showToast(`${orderId} cleared — ready to assign for delivery.`);
    } else if (gateResult.status === 'blocked') {
      showToast(`${orderId} blocked — ${gateResult.reason}`);
    } else {
      createInvoice(orderId, retailerId, amount);
      showToast(`${orderId} held — awaiting payment (prepaid retailer).`);
    }
  };

  const requestException = (orderId: string, reason: string) => {
    if (dataMode === 'live') {
      void api
        .requestException(orderId, reason)
        .then(async () => {
          await hydrateFromBackend();
          showToast(`Exception requested for ${orderId}`);
        })
        .catch((err) => showToast(err instanceof Error ? err.message : 'Exception request failed'));
      return;
    }

    const exId = `EX-${orderId}`;
    setExceptions((prev) => [{ id: exId, orderId, reason, status: 'pending' }, ...prev]);
    showToast(`Exception requested for ${orderId}`);
  };

  const decideException = (exId: string, decision: 'approved' | 'declined') => {
    if (dataMode === 'live') {
      const action =
        decision === 'approved' ? api.approveException(exId) : api.declineException(exId);
      void action
        .then(async () => {
          await hydrateFromBackend();
          showToast(`Exception ${decision}.`);
        })
        .catch((err) => showToast(err instanceof Error ? err.message : 'Exception decision failed'));
      return;
    }

    setExceptions((prev) => prev.map((e) => (e.id === exId ? { ...e, status: decision } : e)));
    const targetEx = exceptions.find((e) => e.id === exId);
    if (!targetEx) return;

    if (decision === 'approved') {
      approveAnyway(targetEx.orderId);
      showToast(`Exception approved — ${targetEx.orderId} ready to assign for delivery.`);
    } else {
      showToast(`Exception declined for ${targetEx.orderId}.`);
    }
  };

  const approveAnyway = (orderId: string) => {
    const order = orders.find((o) => o.id === orderId);
    if (!order || (order.status !== 'held' && order.status !== 'blocked')) return;
    const asked = exceptions.find((e) => e.orderId === orderId && e.status === 'pending');
    if (dataMode === 'live') {
      void (async () => {
        try {
          const id = asked?.id ?? (await api.requestException(orderId, 'Approved by the owner from the dashboard')).exception.id;
          await api.approveException(id);
          await hydrateFromBackend();
          showToast(`${orderId} approved — ready to assign for delivery.`);
        } catch (err) {
          showToast(err instanceof Error ? err.message : 'Approval failed');
        }
      })();
      return;
    }
    const retailer = findRetailer(order.retailerId);
    if (asked) setExceptions((prev) => prev.map((e) => (e.id === asked.id ? { ...e, status: 'approved' } : e)));
    if (retailer?.mode === 'credit') {
      setRetailers((prev) => prev.map((r) => (r.id === retailer.id ? { ...r, outstanding: r.outstanding + order.amount } : r)));
    }
    if (!invoices.some((i) => i.orderId === orderId)) createInvoice(orderId, order.retailerId, order.amount);
    setOrders((prev) => prev.map((o) => (o.id === orderId ? { ...o, status: 'cleared', gate: ['done', 'done', 'done'], heldReason: null } : o)));
  };

  const orderStock = (sku: string, qty: number) => {
    const product = findProduct(sku);
    if (!product || qty <= 0) return;
    if (dataMode === 'live') {
      void (async () => {
        try {
          const { created, skipped } = await api.createReorderDrafts([sku]);
          if (!created.length) return showToast(skipped[0]?.reason || `${product.name} does not need reordering right now`);
          await api.approvePurchaseOrder(created[0].id);
          await hydrateFromBackend();
          showToast(`${created[0].orderedQty} ${product.name} ordered (${created[0].id}).`);
        } catch (err) {
          showToast(err instanceof Error ? err.message : 'Order failed');
        }
      })();
      return;
    }
    setPos((prev) => [{ id: `PO-MF-${poSeq}`, manufacturer: product.manufacturer, sku, orderedQty: qty, status: 'transit' }, ...prev]);
    setPoSeq((prev) => prev + 1);
  };

  const truckArrives = (poId: string) => {
    if (dataMode !== 'live') setPos((prev) => prev.map((p) => (p.id === poId && p.status === 'transit' ? { ...p, status: 'arrived' } : p)));
  };

  const maybeAutoPO = (product: Product, updatedOnHand: number) => {
    if (
      updatedOnHand <= product.reorder &&
      !pos.some((p) => p.sku === product.sku && p.status !== 'received')
    ) {
      const newPo: PurchaseOrder = {
        id: `PO-MF-${poSeq}`,
        manufacturer: product.manufacturer,
        sku: product.sku,
        orderedQty: product.reorder * 2,
        status: 'transit',
      };
      setPoSeq((prev) => prev + 1);
      setPos((prev) => [newPo, ...prev]);
      showToast(
        `Auto-PO ${newPo.id} drafted to ${product.manufacturer} — ${product.name} below reorder point.`
      );
    }
  };

  const refreshFromBackend = async () => {
    if (dataMode !== 'live') return;
    try {
      await hydrateFromBackend();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Refresh failed');
    }
  };

  const assignDelivery = (orderId: string, staffId: string) => {
    const order = orders.find((o) => o.id === orderId);
    if (!order) return;
    if (dataMode === 'live') {
      deliveryAssignments.current[orderId] = staffId;
      void api
        .dispatchOrder(orderId)
        .then(async () => {
          await hydrateFromBackend();
          showToast(`${orderId} dispatched with ${findStaff(staffId)?.name || 'staff'}.`);
        })
        .catch((err) => showToast(err instanceof Error ? err.message : 'Dispatch failed'));
      return;
    }
    const product = findProduct(order.sku);
    const staffMember = findStaff(staffId);
    if (!product || !staffMember) return;

    if (product.onHand < order.qty) {
      showToast(`Cannot assign ${orderId} — insufficient stock on hand.`);
      return;
    }

    const newOnHand = product.onHand - order.qty;
    setProducts((prev) =>
      prev.map((p) => (p.sku === product.sku ? { ...p, onHand: newOnHand } : p))
    );

    addMovement(
      product.sku,
      'out',
      order.qty,
      `Order ${order.id} · ${findRetailer(order.retailerId)?.name}`,
      newOnHand
    );

    setOrders((prev) =>
      prev.map((o) => (o.id === orderId ? { ...o, assignedStaff: staffId, status: 'dispatched' } : o))
    );

    showToast(`${order.id} assigned to ${staffMember.name} — out for delivery, stock deducted.`);
    maybeAutoPO(product, newOnHand);
  };

  const markDelivered = (orderId: string) => {
    if (dataMode === 'live') {
      void api
        .deliverOrder(orderId)
        .then(async () => {
          await hydrateFromBackend();
          showToast(`${orderId} marked delivered.`);
        })
        .catch((err) => showToast(err instanceof Error ? err.message : 'Delivery update failed'));
      return;
    }
    setOrders((prev) => prev.map((o) => (o.id === orderId ? { ...o, status: 'delivered' } : o)));
    showToast(`${orderId} marked delivered.`);
  };

  const addStockManually = (sku: string, qty: number, note: string) => {
    const product = findProduct(sku);
    if (!product || qty <= 0) return;
    const newOnHand = product.onHand + qty;
    setProducts((prev) => prev.map((p) => (p.sku === sku ? { ...p, onHand: newOnHand } : p)));
    addMovement(sku, 'in', qty, note || 'Manual stock addition', newOnHand);
    showToast(`${qty} units added to ${product.name}.`);
  };

  const receivePO = (poId: string) => {
    const targetPo = pos.find((p) => p.id === poId);
    if (!targetPo || targetPo.status === 'received') return;

    if (dataMode === 'live') {
      void api
        .confirmGoodsReceipt(targetPo.id, targetPo.orderedQty)
        .then(async () => {
          await hydrateFromBackend();
          showToast(`${targetPo.id} received & verified — inventory updated.`);
        })
        .catch((err) => showToast(err instanceof Error ? err.message : 'Goods receipt failed'));
      return;
    }

    const product = findProduct(targetPo.sku);
    if (!product) return;

    const newOnHand = product.onHand + targetPo.orderedQty;
    setProducts((prev) =>
      prev.map((p) => (p.sku === targetPo.sku ? { ...p, onHand: newOnHand } : p))
    );
    setPos((prev) => prev.map((p) => (p.id === poId ? { ...p, status: 'received' } : p)));
    addMovement(
      targetPo.sku,
      'in',
      targetPo.orderedQty,
      `${targetPo.id} · ${targetPo.manufacturer}`,
      newOnHand
    );
    showToast(`${targetPo.id} received & verified — inventory updated.`);
  };

  const logReturn = (retailerId: string, sku: string, qty: number, reason: string) => {
    if (dataMode === 'live') {
      void api
        .createReturn(retailerId, sku, qty, reason)
        .then(async ({ returnRequest }) => {
          await hydrateFromBackend();
          showToast(`Return ${returnRequest.id} logged — awaiting warehouse verification.`);
        })
        .catch((err) => showToast(err instanceof Error ? err.message : 'Return logging failed'));
      return;
    }

    const product = findProduct(sku);
    if (!product || qty <= 0) return;
    const newRet: DamageReturn = {
      id: `RM-${retSeq}`,
      retailerId,
      sku,
      qty,
      reason: reason || 'Damage reported',
      status: 'reported',
      manufacturer: product.manufacturer,
      batchId: null,
    };
    setRetSeq((prev) => prev + 1);
    setReturns((prev) => [newRet, ...prev]);
    showToast(`Return ${newRet.id} logged — awaiting warehouse verification.`);
  };

  const verifyReturn = (id: string) => {
    if (dataMode === 'live') {
      void api
        .verifyReturn(id)
        .then(async () => {
          await hydrateFromBackend();
          showToast(`${id} verified — eligible for next manufacturer batch.`);
        })
        .catch((err) => showToast(err instanceof Error ? err.message : 'Verify failed'));
      return;
    }

    setReturns((prev) => prev.map((r) => (r.id === id ? { ...r, status: 'verified' } : r)));
    showToast(`${id} verified — eligible for next manufacturer batch.`);
  };

  const batchReturns = (manufacturer: string) => {
    if (dataMode === 'live') {
      const mfgId = MFG_ID_BY_NAME[manufacturer] || manufacturer;
      void api
        .batchReturns(mfgId)
        .then(async () => {
          await hydrateFromBackend();
          showToast(`Batch created for ${manufacturer}.`);
        })
        .catch((err) => showToast(err instanceof Error ? err.message : 'Batch creation failed'));
      return;
    }

    const eligible = returns.filter(
      (r) => r.status === 'verified' && r.manufacturer === manufacturer
    );
    if (eligible.length === 0) {
      showToast('No verified returns for this manufacturer yet.');
      return;
    }
    const creditAmount = eligible.reduce(
      (acc, r) => acc + r.qty * (findProduct(r.sku)?.price || 0),
      0
    );
    const batchId = `RB-${batchSeq}`;
    setBatchSeq((prev) => prev + 1);

    const newBatch: ReturnBatch = {
      id: batchId,
      manufacturer,
      returnIds: eligible.map((r) => r.id),
      status: 'open',
      creditAmount,
    };

    setReturnBatches((prev) => [newBatch, ...prev]);
    setReturns((prev) =>
      prev.map((r) =>
        eligible.some((e) => e.id === r.id) ? { ...r, status: 'batched', batchId } : r
      )
    );
    showToast(`Batch ${batchId} created — ${eligible.length} return(s) for ${manufacturer}.`);
  };

  const shipBatch = (batchId: string) => {
    if (dataMode === 'live') {
      void api
        .shipReturnBatch(batchId)
        .then(async () => {
          await hydrateFromBackend();
          showToast(`${batchId} shipped to manufacturer.`);
        })
        .catch((err) => showToast(err instanceof Error ? err.message : 'Ship batch failed'));
      return;
    }

    setReturnBatches((prev) =>
      prev.map((b) => (b.id === batchId ? { ...b, status: 'shipped' } : b))
    );
    setReturns((prev) =>
      prev.map((r) => (r.batchId === batchId ? { ...r, status: 'shipped' } : r))
    );
    const b = returnBatches.find((x) => x.id === batchId);
    showToast(
      `${batchId} shipped to ${b?.manufacturer} — credit note of ₹${b?.creditAmount.toLocaleString('en-IN')} expected.`
    );
  };

  const assignTask = (staffId: string, description: string) => {
    const staffMember = findStaff(staffId);
    if (!staffMember || !description) return;
    const newTask: StaffTask = {
      id: `TSK-${taskSeq}`,
      staffId,
      description,
      status: 'assigned',
    };
    setTaskSeq((prev) => prev + 1);
    setTasks((prev) => [newTask, ...prev]);
    showToast(`Task assigned to ${staffMember.name}.`);
  };

  const completeTask = (taskId: string) => {
    setTasks((prev) => prev.map((t) => (t.id === taskId ? { ...t, status: 'done' } : t)));
    showToast(`Task marked done.`);
  };

  const payInvoice = (invId: string) => {
    if (dataMode === 'live') {
      void api
        .payInvoice(invId)
        .then(async () => {
          await hydrateFromBackend();
          showToast(`${invId} marked paid.`);
        })
        .catch((err) => showToast(err instanceof Error ? err.message : 'Payment failed'));
      return;
    }

    const inv = invoices.find((i) => i.id === invId);
    if (!inv || inv.status === 'paid') return;

    setInvoices((prev) => prev.map((i) => (i.id === invId ? { ...i, status: 'paid' } : i)));
    const retailer = findRetailer(inv.retailerId);
    const order = orders.find((o) => o.id === inv.orderId);

    if (order && order.status === 'held') {
      setOrders((prev) =>
        prev.map((o) =>
          o.id === order.id
            ? { ...o, status: 'cleared', gate: ['done', 'done', 'done'], heldReason: null }
            : o
        )
      );
      showToast(`${inv.id} paid — ${order.id} ready to assign for delivery.`);
    } else if (retailer && retailer.mode === 'credit') {
      setRetailers((prev) =>
        prev.map((r) =>
          r.id === retailer.id
            ? { ...r, outstanding: Math.max(0, r.outstanding - inv.amount) }
            : r
        )
      );
      showToast(`${inv.id} paid — retailer outstanding reduced.`);
    } else {
      showToast(`${inv.id} marked paid.`);
    }
  };

  return (
    <DistributorContext.Provider
      value={{
        retailers,
        products,
        staff,
        movements,
        orders,
        invoices,
        exceptions,
        pos,
        returns,
        returnBatches,
        tasks,
        toastMessage,
        selectedLedgerSku,
        dataMode,
        isWakingServer,
        setSelectedLedgerSku,
        showToast,
        placeOrder,
        requestException,
        decideException,
        approveAnyway,
        orderStock,
        truckArrives,
        assignDelivery,
        markDelivered,
        addStockManually,
        receivePO,
        logReturn,
        verifyReturn,
        batchReturns,
        shipBatch,
        assignTask,
        completeTask,
        payInvoice,
        refreshFromBackend,
        findProduct,
        findRetailer,
        findStaff,
      }}
    >
      {children}
    </DistributorContext.Provider>
  );
};

export const useDistributor = () => {
  const context = useContext(DistributorContext);
  if (!context) {
    throw new Error('useDistributor must be used within a DistributorProvider');
  }
  return context;
};
