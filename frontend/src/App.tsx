import React, { useState } from 'react';
import { LandingPage } from './components/LandingPage';
import { DashboardView } from './components/DashboardView';
import { OrdersView } from './components/OrdersView';
import { DeliveriesView } from './components/DeliveriesView';
import { WarehouseView } from './components/WarehouseView';
import { StockLedgerView } from './components/StockLedgerView';
import { GoodsReceiptView } from './components/GoodsReceiptView';
import { ReturnsDamageView } from './components/ReturnsDamageView';
import { StaffTasksView } from './components/StaffTasksView';
import { BillingView } from './components/BillingView';
import { ProfitLossView } from './components/ProfitLossView';
import { ExceptionsView } from './components/ExceptionsView';
import { RetailerCatalogView } from './components/RetailerCatalogView';
import { RetailerOrdersView } from './components/RetailerOrdersView';
import { ManufacturerView } from './components/ManufacturerView';
import { RagAssistantDrawer } from './components/RagAssistantDrawer';
import { ToastNotification } from './components/ToastNotification';
import { MobileBottomNav } from './components/MobileBottomNav';
import { ThemeToggle } from './components/ThemeToggle';
import { ForecastView } from './components/ForecastView';
import { ReorderView } from './components/ReorderView';
import { ClearanceView } from './components/ClearanceView';
import { ReceivablesView } from './components/ReceivablesView';
import { WhatsAppOrderView } from './components/WhatsAppOrderView';
import { BooksHomeView } from './components/books/BooksHomeView';
import { DayBookView } from './components/books/DayBookView';
import { VoucherEntryView } from './components/books/VoucherEntryView';
import { LedgersView } from './components/books/LedgersView';
import { BillwiseCreditView } from './components/books/BillwiseCreditView';
import { GstView } from './components/books/GstView';
import { GodownsView } from './components/books/GodownsView';
import { CostCentresView } from './components/books/CostCentresView';
import { BankReconView } from './components/books/BankReconView';
import { MastersView } from './components/books/MastersView';
import { AuditView } from './components/books/AuditView';
import { DistributorProvider, useDistributor } from './context/DistributorContext';
import { WorkspaceApp } from './workspace/WorkspaceApp';
import { session } from './workspace/api';
import type { PlanId } from './workspace/engine';
import {
  LayoutDashboard, ShoppingBag, Truck, Warehouse, BookOpen, ClipboardCheck,
  AlertOctagon, Users, CreditCard, TrendingUp, AlertTriangle, LogOut, Menu, X,
  MessageSquare, LineChart, PackagePlus, Tag, BellRing,
  Landmark, PenSquare, Scale, Receipt, FileSpreadsheet, Boxes, Target, Banknote, Database, ShieldCheck, ArrowRightLeft
} from 'lucide-react';

export type Role = 'landing' | 'distributor' | 'retailer' | 'warehouse_staff' | 'manufacturer';

const DistributorAppShell: React.FC<{ role: Role; setRole: (r: Role) => void }> = ({ role, setRole }) => {
  const [currentView, setCurrentView] = useState<string>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState<boolean>(false);
  const { orders, products, pos, returns, tasks, exceptions, dataMode, isWakingServer } = useDistributor();

  const handleRoleChange = (newRole: Role) => {
    setRole(newRole);
    setMobileMenuOpen(false);
    if (newRole === 'distributor') setCurrentView('dashboard');
    else if (newRole === 'retailer') setCurrentView('catalog');
    else if (newRole === 'warehouse_staff') setCurrentView('goods_receipt');
    else if (newRole === 'manufacturer') setCurrentView('manufacturer_portal');
  };

  const handleNavClick = (view: string) => {
    setCurrentView(view);
    setMobileMenuOpen(false);
  };

  const clearedOrdersCount = orders.filter(o => o.status === 'cleared').length;
  const reorderCount = products.filter(p => p.onHand <= p.reorder).length;
  const pendingPoCount = pos.filter(p => p.status !== 'received').length;
  const pendingReturnsCount = returns.filter(r => r.status === 'reported' || r.status === 'verified').length;
  const pendingTasksCount = tasks.filter(t => t.status === 'assigned').length;
  const pendingExceptionsCount = exceptions.filter(e => e.status === 'pending').length;

  return (
    <div className="h-screen text-[#1C2624] flex flex-col bg-[#FAFAF7] overflow-hidden">
      {/* Responsive Topbar */}
      <header className="app-topbar h-[54px] bg-white border-b border-[rgba(28,38,36,0.11)] px-3 sm:px-6 flex items-center justify-between sticky top-0 z-40 shrink-0">
        <div className="flex items-center gap-2 sm:gap-3">
          {/* Mobile Hamburger Drawer Toggle */}
          <button
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            className="p-1 text-slate-700 hover:text-black md:hidden rounded-sm focus:outline-none"
            aria-label="Toggle Navigation Drawer"
          >
            {mobileMenuOpen ? <X size={20} /> : <Menu size={20} />}
          </button>

          <button
            onClick={() => setRole('landing')}
            className="flex items-center gap-2 hover:opacity-80 transition-opacity"
            title="Return to Marketing Landing Page"
          >
            <div className="w-5 h-5 border-[1.5px] border-[#C9A15C] flex items-center justify-center mono text-[10px] font-bold text-[#C9A15C]">
              C
            </div>
            <span className="display font-semibold text-sm tracking-tight text-[#1C2624]">ChannelPro</span>
          </button>

          <span className="text-slate-300 hidden sm:inline">|</span>

          <span className="mono text-xs text-slate-500 tracking-wide hidden lg:inline">
            {role === 'distributor' && 'Shree Ganesh Distributors · Bengaluru zone'}
            {role === 'retailer' && 'Sri Krishna Stores · Retailer Portal'}
            {role === 'warehouse_staff' && 'Central Depot Warehouse · Bengaluru'}
            {role === 'manufacturer' && 'Godrej / Cipla Manufacturer Portal'}
          </span>
        </div>

        {/* Responsive Role Toggle */}
        <div className="flex items-center gap-2">
          {/* Backend Connection / Cold-Start Indicator */}
          {isWakingServer ? (
            <span
              className="hidden sm:inline-flex items-center gap-1.5 px-2 py-0.5 rounded-sm bg-[#FFFBEB] border border-[#FDE68A] text-[#92400E] mono text-[10px]"
              title="Free Render backend sleeps when idle"
            >
              Waking the server (up to 60s)...
            </span>
          ) : dataMode === 'live' ? (
            <span
              className="hidden md:inline-flex items-center px-2 py-0.5 rounded-sm bg-emerald-50 border border-emerald-200 text-emerald-800 mono text-[10px]"
              title="Connected to PostgreSQL backend"
            >
              live db
            </span>
          ) : (
            <span
              className="hidden md:inline-flex items-center px-2 py-0.5 rounded-sm bg-slate-100 border border-slate-200 text-slate-600 mono text-[10px]"
              title="Backend unreachable or running in memory mode — showing local demo data"
            >
              demo data
            </span>
          )}

          {/* Mobile role select dropdown */}
          <div className="sm:hidden flex items-center bg-[#1C2624] text-white px-2 py-1 rounded-sm border border-slate-700">
            <span className="mono text-[9px] uppercase text-slate-400 mr-1.5 font-bold">Role:</span>
            <select
              value={role}
              onChange={(e) => handleRoleChange(e.target.value as Role)}
              className="bg-transparent text-white mono text-xs font-semibold focus:outline-none cursor-pointer pr-1"
            >
              <option value="distributor" className="bg-[#1C2624] text-white">Distributor</option>
              <option value="retailer" className="bg-[#1C2624] text-white">Retailer</option>
              <option value="warehouse_staff" className="bg-[#1C2624] text-white">Warehouse</option>
              <option value="manufacturer" className="bg-[#1C2624] text-white">Manufacturer</option>
            </select>
          </div>

          {/* Desktop/Tablet role tab pills */}
          <div className="hidden sm:flex items-center bg-slate-100 p-0.5 rounded-sm text-xs mono border border-slate-200">
            <span className="px-1.5 text-slate-500 text-[10px]">ROLE:</span>
            {(['distributor', 'retailer', 'warehouse_staff', 'manufacturer'] as const).map(r => (
              <button
                key={r}
                onClick={() => handleRoleChange(r)}
                className={`px-2 py-0.5 sm:px-2.5 sm:py-1 rounded-sm text-[10px] sm:text-[11px] capitalize font-medium transition-colors whitespace-nowrap ${role === r
                    ? 'role-pill-active bg-[#1C2624] text-white shadow-xs'
                    : 'text-slate-600 hover:text-black'
                  }`}
              >
                {r === 'warehouse_staff' ? 'Warehouse' : r}
              </button>
            ))}
          </div>

          <ThemeToggle compact />

          <button
            onClick={() => setRole('landing')}
            className="p-1.5 text-slate-500 hover:text-slate-900 transition-colors shrink-0"
            title="Back to Landing Page"
          >
            <LogOut size={16} />
          </button>
        </div>
      </header>

      {/* Mobile Sidebar Overlay Backdrop */}
      {mobileMenuOpen && (
        <div
          onClick={() => setMobileMenuOpen(false)}
          className="fixed inset-0 bg-black/50 z-[45] md:hidden transition-opacity"
        />
      )}

      {/* Shell Body with Sidebar */}
      <div className="flex-1 flex min-h-0 overflow-hidden relative">
        {/* Responsive Left Sidebar Drawer */}
        <aside
          className={`app-sidebar bg-[#1C2624] text-[#D8DED9] p-3 flex flex-col justify-between border-r border-[rgba(28,38,36,0.11)] shrink-0 space-y-6 select-none overflow-y-auto z-[50] transition-all duration-200 ease-in-out ${
            mobileMenuOpen
              ? 'fixed inset-y-0 left-0 w-[240px] shadow-2xl pt-[60px] md:pt-3'
              : 'hidden md:flex md:w-[220px]'
          }`}
        >
          <div className="space-y-4">
            {/* DISTRIBUTOR SIDEBAR NAV */}
            {role === 'distributor' && (
              <>
                <div>
                  <div className="mono text-[10px] uppercase text-[#6E7A76] font-semibold px-2 py-1 tracking-wider">
                    OVERVIEW
                  </div>
                  <nav className="space-y-0.5">
                    <SidebarItem icon={<LayoutDashboard size={14} />} label="Dashboard" active={currentView === 'dashboard'} onClick={() => handleNavClick('dashboard')} />
                  </nav>
                </div>

                <div>
                  <div className="mono text-[10px] uppercase text-[#6E7A76] font-semibold px-2 py-1 tracking-wider">
                    OPERATIONS
                  </div>
                  <nav className="space-y-0.5">
                    <SidebarItem icon={<ShoppingBag size={14} />} label="Orders" badge={orders.length} active={currentView === 'orders'} onClick={() => handleNavClick('orders')} />
                    <SidebarItem icon={<MessageSquare size={14} />} label="WhatsApp Orders" active={currentView === 'whatsapp'} onClick={() => handleNavClick('whatsapp')} />
                    <SidebarItem icon={<Truck size={14} />} label="Deliveries" badge={clearedOrdersCount} active={currentView === 'deliveries'} onClick={() => handleNavClick('deliveries')} />
                    <SidebarItem icon={<BookOpen size={14} />} label="Warehouse Inventory" badge={reorderCount > 0 ? `${reorderCount}` : undefined} active={currentView === 'stock_ledger'} onClick={() => handleNavClick('stock_ledger')} />
                    <SidebarItem icon={<ClipboardCheck size={14} />} label="Goods Receipt" badge={pendingPoCount} active={currentView === 'goods_receipt'} onClick={() => handleNavClick('goods_receipt')} />
                    <SidebarItem icon={<AlertOctagon size={14} />} label="Returns & Damage" badge={pendingReturnsCount} active={currentView === 'returns'} onClick={() => handleNavClick('returns')} />
                    <SidebarItem icon={<Warehouse size={14} />} label="Scarce Allocation" active={currentView === 'warehouse'} onClick={() => handleNavClick('warehouse')} />
                  </nav>
                </div>

                <div>
                  <div className="mono text-[10px] uppercase text-[#6E7A76] font-semibold px-2 py-1 tracking-wider">
                    PLANNING
                  </div>
                  <nav className="space-y-0.5">
                    <SidebarItem icon={<LineChart size={14} />} label="Demand Forecast" active={currentView === 'forecast'} onClick={() => handleNavClick('forecast')} />
                    <SidebarItem icon={<PackagePlus size={14} />} label="Auto-Reorder" active={currentView === 'reorder'} onClick={() => handleNavClick('reorder')} />
                    <SidebarItem icon={<Tag size={14} />} label="Clearance Stock" active={currentView === 'clearance'} onClick={() => handleNavClick('clearance')} />
                  </nav>
                </div>

                <div>
                  <div className="mono text-[10px] uppercase text-[#6E7A76] font-semibold px-2 py-1 tracking-wider">
                    TEAM
                  </div>
                  <nav className="space-y-0.5">
                    <SidebarItem icon={<Users size={14} />} label="Staff & Tasks" badge={pendingTasksCount} active={currentView === 'staff'} onClick={() => handleNavClick('staff')} />
                  </nav>
                </div>

                <div>
                  <div className="mono text-[10px] uppercase text-[#6E7A76] font-semibold px-2 py-1 tracking-wider">
                    FINANCE
                  </div>
                  <nav className="space-y-0.5">
                    <SidebarItem icon={<CreditCard size={14} />} label="Billing & Invoices" active={currentView === 'billing'} onClick={() => handleNavClick('billing')} />
                    <SidebarItem icon={<BellRing size={14} />} label="Receivables" active={currentView === 'receivables'} onClick={() => handleNavClick('receivables')} />
                    <SidebarItem icon={<TrendingUp size={14} />} label="Profit & Loss" active={currentView === 'pnl'} onClick={() => handleNavClick('pnl')} />
                  </nav>
                </div>

                <div>
                  <div className="mono text-[10px] uppercase text-[#6E7A76] font-semibold px-2 py-1 tracking-wider">
                    BOOKS · TALLY-STYLE
                  </div>
                  <nav className="space-y-0.5">
                    <SidebarItem icon={<Landmark size={14} />} label="Accounts Home" active={currentView === 'books_home'} onClick={() => handleNavClick('books_home')} />
                    <SidebarItem icon={<BookOpen size={14} />} label="Day Book" active={currentView === 'books_daybook'} onClick={() => handleNavClick('books_daybook')} />
                    <SidebarItem icon={<PenSquare size={14} />} label="Voucher Entry" active={currentView === 'books_entry'} onClick={() => handleNavClick('books_entry')} />
                    <SidebarItem icon={<Scale size={14} />} label="Ledgers & Trial Bal." active={currentView === 'books_ledgers'} onClick={() => handleNavClick('books_ledgers')} />
                    <SidebarItem icon={<Receipt size={14} />} label="Bill-wise & Credit" active={currentView === 'books_billwise'} onClick={() => handleNavClick('books_billwise')} />
                    <SidebarItem icon={<FileSpreadsheet size={14} />} label="GST Returns" active={currentView === 'books_gst'} onClick={() => handleNavClick('books_gst')} />
                    <SidebarItem icon={<Boxes size={14} />} label="Godowns & Units" active={currentView === 'books_godowns'} onClick={() => handleNavClick('books_godowns')} />
                    <SidebarItem icon={<Target size={14} />} label="Cost Centres" active={currentView === 'books_costcentres'} onClick={() => handleNavClick('books_costcentres')} />
                    <SidebarItem icon={<Banknote size={14} />} label="Bank Reconciliation" active={currentView === 'books_bank'} onClick={() => handleNavClick('books_bank')} />
                    <SidebarItem icon={<Database size={14} />} label="Masters & Import" active={currentView === 'books_masters'} onClick={() => handleNavClick('books_masters')} />
                    <SidebarItem icon={<ShieldCheck size={14} />} label="Audit & Period Lock" active={currentView === 'books_audit'} onClick={() => handleNavClick('books_audit')} />
                  </nav>
                </div>

                <div>
                  <div className="mono text-[10px] uppercase text-[#6E7A76] font-semibold px-2 py-1 tracking-wider">
                    COORDINATION
                  </div>
                  <nav className="space-y-0.5">
                    <SidebarItem icon={<AlertTriangle size={14} />} label="Exceptions" badge={pendingExceptionsCount} active={currentView === 'exceptions'} onClick={() => handleNavClick('exceptions')} />
                  </nav>
                </div>
              </>
            )}

            {/* RETAILER SIDEBAR NAV */}
            {role === 'retailer' && (
              <>
                <div>
                  <div className="mono text-[10px] uppercase text-[#6E7A76] font-semibold px-2 py-1 tracking-wider">
                    ORDER
                  </div>
                  <nav className="space-y-0.5">
                    <SidebarItem icon={<ShoppingBag size={14} />} label="Product Catalog" active={currentView === 'catalog'} onClick={() => handleNavClick('catalog')} />
                    <SidebarItem icon={<Tag size={14} />} label="Clearance Deals" active={currentView === 'clearance_shop'} onClick={() => handleNavClick('clearance_shop')} />
                    <SidebarItem icon={<MessageSquare size={14} />} label="Order by Message" active={currentView === 'whatsapp_retailer'} onClick={() => handleNavClick('whatsapp_retailer')} />
                  </nav>
                </div>

                <div>
                  <div className="mono text-[10px] uppercase text-[#6E7A76] font-semibold px-2 py-1 tracking-wider">
                    TRACK
                  </div>
                  <nav className="space-y-0.5">
                    <SidebarItem icon={<ClipboardCheck size={14} />} label="My Orders" active={currentView === 'retailer_orders'} onClick={() => handleNavClick('retailer_orders')} />
                  </nav>
                </div>
              </>
            )}

            {/* WAREHOUSE STAFF SIDEBAR NAV */}
            {role === 'warehouse_staff' && (
              <>
                <div>
                  <div className="mono text-[10px] uppercase text-[#6E7A76] font-semibold px-2 py-1 tracking-wider">
                    OPERATIONS
                  </div>
                  <nav className="space-y-0.5">
                    <SidebarItem icon={<ClipboardCheck size={14} />} label="Goods Receipt" badge={pendingPoCount} active={currentView === 'goods_receipt'} onClick={() => handleNavClick('goods_receipt')} />
                    <SidebarItem icon={<BookOpen size={14} />} label="Stock Ledger" active={currentView === 'stock_ledger'} onClick={() => handleNavClick('stock_ledger')} />
                    <SidebarItem icon={<Warehouse size={14} />} label="Scarce Allocation" active={currentView === 'warehouse'} onClick={() => handleNavClick('warehouse')} />
                    <SidebarItem icon={<PackagePlus size={14} />} label="Reorder Status" active={currentView === 'reorder'} onClick={() => handleNavClick('reorder')} />
                    <SidebarItem icon={<Tag size={14} />} label="Clearance Stock" active={currentView === 'clearance'} onClick={() => handleNavClick('clearance')} />
                  </nav>
                </div>

                <div>
                  <div className="mono text-[10px] uppercase text-[#6E7A76] font-semibold px-2 py-1 tracking-wider">
                    STOCK BOOKS
                  </div>
                  <nav className="space-y-0.5">
                    <SidebarItem icon={<Boxes size={14} />} label="Godowns & Units" active={currentView === 'books_godowns'} onClick={() => handleNavClick('books_godowns')} />
                    <SidebarItem icon={<ArrowRightLeft size={14} />} label="Stock Journal" active={currentView === 'books_entry_stock'} onClick={() => handleNavClick('books_entry_stock')} />
                  </nav>
                </div>
              </>
            )}

            {/* MANUFACTURER SIDEBAR NAV */}
            {role === 'manufacturer' && (
              <>
                <div>
                  <div className="mono text-[10px] uppercase text-[#6E7A76] font-semibold px-2 py-1 tracking-wider">
                    MANUFACTURER PORTAL
                  </div>
                  <nav className="space-y-0.5">
                    <SidebarItem icon={<Warehouse size={14} />} label="Inbound POs & RMA" active={currentView === 'manufacturer_portal'} onClick={() => handleNavClick('manufacturer_portal')} />
                  </nav>
                </div>
              </>
            )}
          </div>

          <div className="border-t border-[#2A362F] pt-3 mono text-[10px] text-[#6E7A76]">
            ChannelPro v1.2.0<br />
            Live Operations Ledger
          </div>
        </aside>

        {/* Main Content Area */}
        <main className="flex-1 p-3 sm:p-6 pb-28 md:pb-24 overflow-y-auto min-w-0">
          {currentView === 'dashboard' && <DashboardView onNavigate={setCurrentView} />}
          {currentView === 'orders' && <OrdersView />}
          {currentView === 'deliveries' && <DeliveriesView />}
          {currentView === 'warehouse' && <WarehouseView />}
          {currentView === 'stock_ledger' && <StockLedgerView />}
          {currentView === 'goods_receipt' && <GoodsReceiptView />}
          {currentView === 'returns' && <ReturnsDamageView />}
          {currentView === 'staff' && <StaffTasksView />}
          {currentView === 'billing' && <BillingView />}
          {currentView === 'pnl' && <ProfitLossView />}
          {currentView === 'exceptions' && <ExceptionsView />}
          {currentView === 'catalog' && <RetailerCatalogView onOrderPlaced={() => handleNavClick('retailer_orders')} />}
          {currentView === 'retailer_orders' && <RetailerOrdersView />}
          {currentView === 'manufacturer_portal' && <ManufacturerView />}
          {currentView === 'forecast' && <ForecastView />}
          {currentView === 'reorder' && <ReorderView canApprove={role === 'distributor'} />}
          {currentView === 'clearance' && <ClearanceView mode="manage" />}
          {currentView === 'clearance_shop' && <ClearanceView mode="shop" />}
          {currentView === 'receivables' && <ReceivablesView />}
          {currentView === 'whatsapp' && <WhatsAppOrderView asRetailer={false} />}
          {currentView === 'whatsapp_retailer' && <WhatsAppOrderView asRetailer />}
          {currentView === 'books_home' && <BooksHomeView onNavigate={handleNavClick} />}
          {currentView === 'books_daybook' && <DayBookView />}
          {currentView === 'books_entry' && <VoucherEntryView />}
          {currentView === 'books_entry_stock' && <VoucherEntryView onlyStock={role !== 'distributor'} initialTab="stock" />}
          {currentView === 'books_ledgers' && <LedgersView />}
          {currentView === 'books_billwise' && <BillwiseCreditView />}
          {currentView === 'books_gst' && <GstView />}
          {currentView === 'books_godowns' && <GodownsView onNavigate={handleNavClick} canManage={role === 'distributor'} />}
          {currentView === 'books_costcentres' && <CostCentresView />}
          {currentView === 'books_bank' && <BankReconView />}
          {currentView === 'books_masters' && <MastersView />}
          {currentView === 'books_audit' && <AuditView />}
        </main>
      </div>

      {/* Mobile App Bottom Navigation Bar */}
      <MobileBottomNav
        currentView={currentView}
        onNavigate={handleNavClick}
        onToggleMenu={() => setMobileMenuOpen(!mobileMenuOpen)}
      />

      <ToastNotification />
      <RagAssistantDrawer role={role} />
    </div>
  );
};

export const App: React.FC = () => {
  const [role, setRole] = useState<Role>('landing');
  // A subscriber's own workspace (sign-up / log-in), separate from the live demo below.
  const [workspace, setWorkspace] = useState<{ start: 'signup' | 'login'; plan?: PlanId } | null>(null);

  if (workspace) {
    return (
      <WorkspaceApp
        start={workspace.start}
        plan={workspace.plan}
        onExit={() => setWorkspace(null)}
        onOpenFullApp={() => { setWorkspace(null); setRole('distributor'); }}
      />
    );
  }

  if (role === 'landing') {
    return (
      <LandingPage
        onEnterApp={(r) => setRole((r as Role) || 'distributor')}
        onStartTrial={(plan) => setWorkspace({ start: 'signup', plan })}
        onLogin={() => setWorkspace({ start: 'login' })}
        hasSession={Boolean(session.get())}
      />
    );
  }

  return (
    <DistributorProvider activeRole={role}>
      <DistributorAppShell role={role} setRole={setRole} />
    </DistributorProvider>
  );
};

interface SidebarItemProps {
  icon: React.ReactNode;
  label: string;
  badge?: string | number;
  active: boolean;
  onClick: () => void;
}

const SidebarItem: React.FC<SidebarItemProps> = ({ icon, label, badge, active, onClick }) => (
  <button
    onClick={onClick}
    className={`w-full flex items-center justify-between px-2 py-1.5 rounded-[3px] text-[12px] whitespace-nowrap transition-colors ${active
        ? 'bg-[#2A362F] text-white font-medium shadow-xs'
        : 'text-[#AEB8B4] hover:bg-[#232E28] hover:text-[#DCE3DF]'
      }`}
  >
    <div className="flex items-center gap-2 shrink-0">
      <span className="shrink-0">{icon}</span>
      <span>{label}</span>
    </div>
    {badge !== undefined && badge !== 0 && (
      <span className={`mono text-[10.5px] px-1.5 py-0.2 rounded-[2px] shrink-0 ml-1 ${active ? 'text-[#C9A15C]' : 'text-[#6E7A76]'}`}>
        {badge}
      </span>
    )}
  </button>
);
