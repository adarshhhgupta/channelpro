import React, { createContext, ReactNode, useContext, useState } from 'react';

/**
 * Sample data for the tools of the older app that are not part of the workspace yet: GST invoices, payment
 * reminders, damage returns and clearance (see workspace/owner/PreviewPage). It lives until the page is left.
 */

export interface Retailer {
  id: string;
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
  manufacturer: string;
  hsn: string;
}
export interface Order {
  id: string;
  retailerId: string;
  sku: string;
  qty: number;
  amount: number;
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

const sampleRetailers: Retailer[] = [
  { id: 'RET-01', name: 'Sri Krishna Stores', mode: 'credit', creditLimit: 80000, outstanding: 12400, address: '12 Avenue Road, Chickpet, Bengaluru, KA 560053', gstin: '29AACPS1234F1Z2' },
  { id: 'RET-02', name: 'New Milan Traders', mode: 'prepaid', creditLimit: 0, outstanding: 0, address: '45 Commercial Street, Bengaluru, KA 560001', gstin: '29AAGCN5678H1Z9' },
  { id: 'RET-03', name: 'Raghav Agencies', mode: 'credit', creditLimit: 50000, outstanding: 38600, address: '7 KR Market Road, Bengaluru, KA 560002', gstin: '29AAMFR4321K1Z6' },
  { id: 'RET-04', name: 'Venkatesh Enterprises', mode: 'credit', creditLimit: 120000, outstanding: 34600, address: '22 Malleshwaram Main Rd, Bengaluru, KA 560003', gstin: '29AAJCV8765M1Z3' },
  { id: 'RET-05', name: 'Annapurna Bazaar', mode: 'cod', creditLimit: 0, outstanding: 0, address: '3 Jayanagar 4th Block, Bengaluru, KA 560011', gstin: '29AAKCA2468P1Z7' },
];
const products: Product[] = [
  { sku: 'SKU-RC-005', name: 'Basmati Rice 5kg', price: 620, onHand: 42, manufacturer: 'Amul Distribution Co.', hsn: '1006' },
  { sku: 'SKU-CO-012', name: 'Cooking Oil 1L', price: 142, onHand: 310, manufacturer: 'Amul Distribution Co.', hsn: '1512' },
  { sku: 'SKU-DT-021', name: 'Detergent Powder 1kg', price: 98, onHand: 180, manufacturer: 'Sunrise Chemicals', hsn: '3402' },
  { sku: 'SKU-TP-009', name: 'Tea Powder 250g', price: 85, onHand: 96, manufacturer: 'Golden Harvest Foods', hsn: '0902' },
];
const orders: Order[] = [
  { id: 'PO-2221', retailerId: 'RET-02', sku: 'SKU-CO-012', qty: 60, amount: 8520 },
  { id: 'PO-2219', retailerId: 'RET-01', sku: 'SKU-DT-021', qty: 40, amount: 3920 },
  { id: 'PO-2218', retailerId: 'RET-05', sku: 'SKU-TP-009', qty: 30, amount: 2550 },
  { id: 'PO-2217', retailerId: 'RET-04', sku: 'SKU-CO-012', qty: 80, amount: 11360 },
  { id: 'PO-2216', retailerId: 'RET-01', sku: 'SKU-RC-005', qty: 10, amount: 6200 },
  { id: 'PO-2215', retailerId: 'RET-05', sku: 'SKU-DT-021', qty: 25, amount: 2450 },
];
const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
const sampleInvoices = (): Invoice[] =>
  orders.map((o, i) => ({ id: `INV-${1045 - i}`, orderId: o.id, retailerId: o.retailerId, amount: o.amount, status: o.id === 'PO-2215' ? 'paid' : 'unpaid', date: day(0), dueDate: day(15) }));
const sampleReturns: DamageReturn[] = [
  { id: 'RM-1', retailerId: 'RET-01', sku: 'SKU-DT-021', qty: 6, reason: 'Packets torn in transit', status: 'reported', manufacturer: 'Sunrise Chemicals', batchId: null },
];

const findProduct = (sku: string) => products.find((p) => p.sku === sku);

function useSample() {
  const [retailers, setRetailers] = useState(sampleRetailers);
  const [invoices, setInvoices] = useState(sampleInvoices);
  const [returns, setReturns] = useState(sampleReturns);
  const [returnBatches, setReturnBatches] = useState<ReturnBatch[]>([]);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage((now) => (now === msg ? null : now)), 3200);
  };
  const findRetailer = (id: string) => retailers.find((r) => r.id === id);

  return {
    retailers,
    products,
    orders,
    invoices,
    returns,
    returnBatches,
    toastMessage,
    showToast,
    findProduct,
    findRetailer,

    payInvoice(id: string) {
      const inv = invoices.find((i) => i.id === id);
      if (!inv || inv.status === 'paid') return;
      setInvoices((all) => all.map((i) => (i.id === id ? { ...i, status: 'paid' } : i)));
      setRetailers((all) => all.map((r) => (r.id === inv.retailerId && r.mode === 'credit' ? { ...r, outstanding: Math.max(0, r.outstanding - inv.amount) } : r)));
      showToast(`${id} is paid.`);
    },
    logReturn(retailerId: string, sku: string, qty: number, reason: string) {
      const manufacturer = findProduct(sku)?.manufacturer;
      if (!manufacturer || qty <= 0) return;
      const id = `RM-${returns.length + 1}`;
      setReturns((all) => [{ id, retailerId, sku, qty, reason: reason || 'Damage reported', status: 'reported', manufacturer, batchId: null }, ...all]);
      showToast(`Return ${id} is logged. The godown checks it next.`);
    },
    verifyReturn(id: string) {
      setReturns((all) => all.map((r) => (r.id === id ? { ...r, status: 'verified' } : r)));
      showToast(`${id} is checked and goes with the next batch.`);
    },
    batchReturns(manufacturer: string) {
      const mine = returns.filter((r) => r.status === 'verified' && r.manufacturer === manufacturer).map((r) => r.id);
      if (!mine.length) return showToast('No checked returns for this manufacturer yet.');
      const id = `RB-${returnBatches.length + 1}`;
      const creditAmount = returns.filter((r) => mine.includes(r.id)).reduce((t, r) => t + r.qty * (findProduct(r.sku)?.price ?? 0), 0);
      setReturnBatches((all) => [{ id, manufacturer, returnIds: mine, status: 'open', creditAmount }, ...all]);
      setReturns((all) => all.map((r) => (mine.includes(r.id) ? { ...r, status: 'batched', batchId: id } : r)));
      showToast(`Batch ${id} has ${mine.length} ${mine.length === 1 ? 'return' : 'returns'} for ${manufacturer}`);
    },
    shipBatch(id: string) {
      const batch = returnBatches.find((b) => b.id === id);
      setReturnBatches((all) => all.map((b) => (b.id === id ? { ...b, status: 'shipped' } : b)));
      setReturns((all) => all.map((r) => (r.batchId === id ? { ...r, status: 'shipped' } : r)));
      if (batch) showToast(`${id} is on its way to ${batch.manufacturer} A credit note of ₹${batch.creditAmount.toLocaleString('en-IN')} should follow.`);
    },
  };
}

const DistributorContext = createContext<ReturnType<typeof useSample> | null>(null);
export const DistributorProvider: React.FC<{ children: ReactNode }> = ({ children }) => <DistributorContext.Provider value={useSample()}>{children}</DistributorContext.Provider>;
export function useDistributor() {
  const context = useContext(DistributorContext);
  if (!context) throw new Error('useDistributor must be used within a DistributorProvider');
  return context;
}
