import React from 'react';
import { DashboardView } from './DashboardView';
import { OrdersView } from './OrdersView';
import { DeliveriesView } from './DeliveriesView';
import { WarehouseView } from './WarehouseView';
import { StockLedgerView } from './StockLedgerView';
import { GoodsReceiptView } from './GoodsReceiptView';
import { ReturnsDamageView } from './ReturnsDamageView';
import { StaffTasksView } from './StaffTasksView';
import { BillingView } from './BillingView';
import { ProfitLossView } from './ProfitLossView';
import { ExceptionsView } from './ExceptionsView';
import { RetailerCatalogView } from './RetailerCatalogView';
import { RetailerOrdersView } from './RetailerOrdersView';
import { ManufacturerView } from './ManufacturerView';
import { ForecastView } from './ForecastView';
import { ReorderView } from './ReorderView';
import { ClearanceView } from './ClearanceView';
import { ReceivablesView } from './ReceivablesView';
import { WhatsAppOrderView } from './WhatsAppOrderView';
import { BooksHomeView } from './books/BooksHomeView';
import { DayBookView } from './books/DayBookView';
import { VoucherEntryView } from './books/VoucherEntryView';
import { LedgersView } from './books/LedgersView';
import { BillwiseCreditView } from './books/BillwiseCreditView';
import { GstView } from './books/GstView';
import { GodownsView } from './books/GodownsView';
import { CostCentresView } from './books/CostCentresView';
import { BankReconView } from './books/BankReconView';
import { MastersView } from './books/MastersView';
import { AuditView } from './books/AuditView';

export type LegacyRole = 'distributor' | 'retailer' | 'warehouse_staff' | 'manufacturer';

/**
 * Every screen of the full ChannelPro app (Phase 1 insights, Tally-style books,
 * operations, portals). Shared by the classic live demo and the demo workspace.
 */
export const LegacyScreen: React.FC<{ view: string; role: string; onNavigate: (view: string) => void }> = ({ view, role, onNavigate }) => (
  <>
          {view === 'dashboard' && <DashboardView onNavigate={onNavigate} />}
          {view === 'orders' && <OrdersView />}
          {view === 'deliveries' && <DeliveriesView />}
          {view === 'warehouse' && <WarehouseView />}
          {view === 'stock_ledger' && <StockLedgerView />}
          {view === 'goods_receipt' && <GoodsReceiptView />}
          {view === 'returns' && <ReturnsDamageView />}
          {view === 'staff' && <StaffTasksView />}
          {view === 'billing' && <BillingView />}
          {view === 'pnl' && <ProfitLossView />}
          {view === 'exceptions' && <ExceptionsView />}
          {view === 'catalog' && <RetailerCatalogView onOrderPlaced={() => onNavigate('retailer_orders')} />}
          {view === 'retailer_orders' && <RetailerOrdersView />}
          {view === 'manufacturer_portal' && <ManufacturerView />}
          {view === 'forecast' && <ForecastView />}
          {view === 'reorder' && <ReorderView canApprove={role === 'distributor'} />}
          {view === 'clearance' && <ClearanceView mode="manage" />}
          {view === 'clearance_shop' && <ClearanceView mode="shop" />}
          {view === 'receivables' && <ReceivablesView />}
          {view === 'whatsapp' && <WhatsAppOrderView asRetailer={false} />}
          {view === 'whatsapp_retailer' && <WhatsAppOrderView asRetailer />}
          {view === 'books_home' && <BooksHomeView onNavigate={onNavigate} />}
          {view === 'books_daybook' && <DayBookView />}
          {view === 'books_entry' && <VoucherEntryView />}
          {view === 'books_entry_stock' && <VoucherEntryView onlyStock={role !== 'distributor'} initialTab="stock" />}
          {view === 'books_ledgers' && <LedgersView />}
          {view === 'books_billwise' && <BillwiseCreditView />}
          {view === 'books_gst' && <GstView />}
          {view === 'books_godowns' && <GodownsView onNavigate={onNavigate} canManage={role === 'distributor'} />}
          {view === 'books_costcentres' && <CostCentresView />}
          {view === 'books_bank' && <BankReconView />}
          {view === 'books_masters' && <MastersView />}
          {view === 'books_audit' && <AuditView />}
  </>
);

export interface LegacyItem { id: string; label: string; role: LegacyRole }

/** The classic screens, grouped as they appear in the demo workspace sidebar. */
export const LEGACY_GROUPS: { group: string; items: LegacyItem[] }[] = [
  {
    group: 'Operations',
    items: [
      { id: 'dashboard', label: 'Ops dashboard', role: 'distributor' },
      { id: 'orders', label: 'Order desk', role: 'distributor' },
      { id: 'whatsapp', label: 'WhatsApp orders', role: 'distributor' },
      { id: 'deliveries', label: 'Deliveries', role: 'distributor' },
      { id: 'warehouse', label: 'Warehouse inventory', role: 'distributor' },
      { id: 'goods_receipt', label: 'Goods receipt', role: 'distributor' },
      { id: 'returns', label: 'Returns & damage', role: 'distributor' },
      { id: 'staff', label: 'Warehouse staff & tasks', role: 'distributor' },
      { id: 'exceptions', label: 'Exceptions', role: 'distributor' },
    ],
  },
  {
    group: 'Planning',
    items: [
      { id: 'forecast', label: 'Demand forecast', role: 'distributor' },
      { id: 'reorder', label: 'Auto-reorder', role: 'distributor' },
      { id: 'clearance', label: 'Clearance stock', role: 'distributor' },
    ],
  },
  {
    group: 'Finance',
    items: [
      { id: 'billing', label: 'Billing & invoices', role: 'distributor' },
      { id: 'receivables', label: 'Receivables', role: 'distributor' },
      { id: 'pnl', label: 'Profit & loss statement', role: 'distributor' },
    ],
  },
  {
    group: 'Books · Tally-style',
    items: [
      { id: 'books_home', label: 'Accounts home', role: 'distributor' },
      { id: 'books_daybook', label: 'Day book', role: 'distributor' },
      { id: 'books_entry', label: 'Voucher entry', role: 'distributor' },
      { id: 'books_ledgers', label: 'Ledgers & trial bal.', role: 'distributor' },
      { id: 'books_billwise', label: 'Bill-wise & credit', role: 'distributor' },
      { id: 'books_gst', label: 'GST returns', role: 'distributor' },
      { id: 'books_godowns', label: 'Godowns & units', role: 'distributor' },
      { id: 'books_costcentres', label: 'Cost centres', role: 'distributor' },
      { id: 'books_bank', label: 'Bank reconciliation', role: 'distributor' },
      { id: 'books_masters', label: 'Masters & import', role: 'distributor' },
      { id: 'books_audit', label: 'Audit & period lock', role: 'distributor' },
    ],
  },
  {
    group: 'Warehouse desk',
    items: [
      { id: 'stock_ledger', label: 'Stock ledger', role: 'warehouse_staff' },
      { id: 'books_entry_stock', label: 'Stock journal', role: 'warehouse_staff' },
    ],
  },
  {
    group: 'Portals',
    items: [
      { id: 'catalog', label: 'Retailer · catalog', role: 'retailer' },
      { id: 'clearance_shop', label: 'Retailer · clearance deals', role: 'retailer' },
      { id: 'whatsapp_retailer', label: 'Retailer · order by message', role: 'retailer' },
      { id: 'retailer_orders', label: 'Retailer · my orders', role: 'retailer' },
      { id: 'manufacturer_portal', label: 'Manufacturer · POs & RMA', role: 'manufacturer' },
    ],
  },
];
