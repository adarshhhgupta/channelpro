import React, { useState } from 'react';
import { LandingPage } from './components/LandingPage';
import { DashboardView } from './components/DashboardView';
import { OrdersView } from './components/OrdersView';
import { WarehouseView } from './components/WarehouseView';
import { StockLedgerView } from './components/StockLedgerView';
import { GoodsReceiptView } from './components/GoodsReceiptView';
import { BillingView } from './components/BillingView';
import { ProfitLossView } from './components/ProfitLossView';
import { ExceptionsView } from './components/ExceptionsView';
import { RetailerCatalogView } from './components/RetailerCatalogView';
import { RetailerOrdersView } from './components/RetailerOrdersView';
import { ManufacturerView } from './components/ManufacturerView';
import { RagAssistantDrawer } from './components/RagAssistantDrawer';
import { 
  LayoutDashboard, ShoppingBag, Warehouse, BookOpen, ClipboardCheck, 
  CreditCard, TrendingUp, AlertTriangle, UserCheck, Layers, LogOut, ArrowLeft
} from 'lucide-react';

export type Role = 'landing' | 'distributor' | 'retailer' | 'warehouse_staff' | 'manufacturer';

export const App: React.FC = () => {
  const [role, setRole] = useState<Role>('landing');
  const [currentView, setCurrentView] = useState<string>('dashboard');

  const handleRoleChange = (newRole: Role) => {
    setRole(newRole);
    if (newRole === 'distributor') setCurrentView('dashboard');
    else if (newRole === 'retailer') setCurrentView('catalog');
    else if (newRole === 'warehouse_staff') setCurrentView('goods_receipt');
    else if (newRole === 'manufacturer') setCurrentView('manufacturer_portal');
  };

  if (role === 'landing') {
    return <LandingPage onEnterApp={(r) => handleRoleChange((r as Role) || 'distributor')} />;
  }

  return (
    <div className="min-h-screen text-[var(--ink)] flex flex-col">
      {/* Topbar */}
      <header className="h-14 bg-[rgba(250,250,247,0.92)] backdrop-blur-md border-b border-[var(--line)] px-6 flex items-center justify-between sticky top-0 z-40">
        <div className="flex items-center gap-3">
          <button 
            onClick={() => setRole('landing')}
            className="flex items-center gap-2 hover:opacity-80 transition-opacity"
            title="Return to Marketing Landing Page"
          >
            <div className="w-6 h-6 border-[1.5px] border-[var(--ink)] flex items-center justify-center mono text-[11px] font-medium">
              C
            </div>
            <span className="display font-semibold text-sm tracking-tight">ChannelPro</span>
          </button>

          <span className="text-slate-300">|</span>

          <span className="mono text-xs text-slate-500 uppercase tracking-wider">
            {role === 'distributor' && 'Sri Krishna Logistics Hub · South Zone'}
            {role === 'retailer' && 'Sri Krishna Stores · Retailer Portal'}
            {role === 'warehouse_staff' && 'Central Depot Warehouse · Bengaluru'}
            {role === 'manufacturer' && 'Godrej / Cipla Manufacturer Portal'}
          </span>
        </div>

        {/* Live Interactive Role Toggle */}
        <div className="flex items-center gap-3">
          <div className="flex items-center bg-slate-200/80 p-0.5 rounded-sm text-xs mono">
            <span className="px-2 text-slate-500 text-[11px]">ROLE:</span>
            {(['distributor', 'retailer', 'warehouse_staff', 'manufacturer'] as const).map(r => (
              <button
                key={r}
                onClick={() => handleRoleChange(r)}
                className={`px-2.5 py-1 rounded-sm text-[11px] capitalize font-medium transition-colors ${
                  role === r
                    ? 'bg-[var(--ink)] text-white shadow-xs'
                    : 'text-slate-700 hover:text-black'
                }`}
              >
                {r.replace('_', ' ')}
              </button>
            ))}
          </div>

          <button
            onClick={() => setRole('landing')}
            className="p-1.5 text-slate-500 hover:text-slate-900 transition-colors"
            title="Back to Landing Page"
          >
            <LogOut size={16} />
          </button>
        </div>
      </header>

      {/* Shell Body with Sidebar */}
      <div className="flex-1 flex">
        {/* Left Sidebar (208px wide) */}
        <aside className="w-[208px] bg-[var(--ink)] text-slate-300 p-4 flex flex-col justify-between border-r border-[var(--line)] shrink-0">
          <div className="space-y-6">
            {/* DISTRIBUTOR SIDEBAR NAV */}
            {role === 'distributor' && (
              <>
                <div>
                  <div className="mono text-[10px] uppercase text-slate-400 font-semibold px-2 mb-2 tracking-wider">
                    OVERVIEW
                  </div>
                  <nav className="space-y-0.5">
                    <SidebarItem icon={<LayoutDashboard size={15} />} label="Dashboard" active={currentView === 'dashboard'} onClick={() => setCurrentView('dashboard')} />
                    <SidebarItem icon={<ShoppingBag size={15} />} label="Orders" active={currentView === 'orders'} onClick={() => setCurrentView('orders')} />
                    <SidebarItem icon={<Warehouse size={15} />} label="Warehouse" active={currentView === 'warehouse'} onClick={() => setCurrentView('warehouse')} />
                    <SidebarItem icon={<BookOpen size={15} />} label="Stock Ledger" active={currentView === 'stock_ledger'} onClick={() => setCurrentView('stock_ledger')} />
                    <SidebarItem icon={<ClipboardCheck size={15} />} label="Goods Receipt" active={currentView === 'goods_receipt'} onClick={() => setCurrentView('goods_receipt')} />
                  </nav>
                </div>

                <div>
                  <div className="mono text-[10px] uppercase text-slate-400 font-semibold px-2 mb-2 tracking-wider">
                    FINANCE
                  </div>
                  <nav className="space-y-0.5">
                    <SidebarItem icon={<CreditCard size={15} />} label="Billing & Invoices" active={currentView === 'billing'} onClick={() => setCurrentView('billing')} />
                    <SidebarItem icon={<TrendingUp size={15} />} label="Profit & Loss" active={currentView === 'pnl'} onClick={() => setCurrentView('pnl')} />
                  </nav>
                </div>

                <div>
                  <div className="mono text-[10px] uppercase text-slate-400 font-semibold px-2 mb-2 tracking-wider">
                    COORDINATION
                  </div>
                  <nav className="space-y-0.5">
                    <SidebarItem icon={<AlertTriangle size={15} />} label="Exceptions" active={currentView === 'exceptions'} onClick={() => setCurrentView('exceptions')} />
                  </nav>
                </div>
              </>
            )}

            {/* RETAILER SIDEBAR NAV */}
            {role === 'retailer' && (
              <>
                <div>
                  <div className="mono text-[10px] uppercase text-slate-400 font-semibold px-2 mb-2 tracking-wider">
                    ORDER
                  </div>
                  <nav className="space-y-0.5">
                    <SidebarItem icon={<ShoppingBag size={15} />} label="Product Catalog" active={currentView === 'catalog'} onClick={() => setCurrentView('catalog')} />
                  </nav>
                </div>

                <div>
                  <div className="mono text-[10px] uppercase text-slate-400 font-semibold px-2 mb-2 tracking-wider">
                    TRACK
                  </div>
                  <nav className="space-y-0.5">
                    <SidebarItem icon={<ClipboardCheck size={15} />} label="My Orders" active={currentView === 'retailer_orders'} onClick={() => setCurrentView('retailer_orders')} />
                  </nav>
                </div>
              </>
            )}

            {/* WAREHOUSE STAFF SIDEBAR NAV */}
            {role === 'warehouse_staff' && (
              <>
                <div>
                  <div className="mono text-[10px] uppercase text-slate-400 font-semibold px-2 mb-2 tracking-wider">
                    OPERATIONS
                  </div>
                  <nav className="space-y-0.5">
                    <SidebarItem icon={<ClipboardCheck size={15} />} label="Goods Receipt" active={currentView === 'goods_receipt'} onClick={() => setCurrentView('goods_receipt')} />
                    <SidebarItem icon={<BookOpen size={15} />} label="Stock Ledger" active={currentView === 'stock_ledger'} onClick={() => setCurrentView('stock_ledger')} />
                    <SidebarItem icon={<Warehouse size={15} />} label="Scarce Allocation" active={currentView === 'warehouse'} onClick={() => setCurrentView('warehouse')} />
                  </nav>
                </div>
              </>
            )}

            {/* MANUFACTURER SIDEBAR NAV */}
            {role === 'manufacturer' && (
              <>
                <div>
                  <div className="mono text-[10px] uppercase text-slate-400 font-semibold px-2 mb-2 tracking-wider">
                    MANUFACTURER PORTAL
                  </div>
                  <nav className="space-y-0.5">
                    <SidebarItem icon={<Warehouse size={15} />} label="Inbound POs & RMA" active={currentView === 'manufacturer_portal'} onClick={() => setCurrentView('manufacturer_portal')} />
                  </nav>
                </div>
              </>
            )}
          </div>

          <div className="border-t border-slate-700/60 pt-3 mono text-[10px] text-slate-400">
            ChannelPro v1.0.0<br />
            Operations Ledger
          </div>
        </aside>

        {/* Main Content Area */}
        <main className="flex-1 p-6 overflow-y-auto max-w-7xl">
          {currentView === 'dashboard' && <DashboardView onNavigate={setCurrentView} />}
          {currentView === 'orders' && <OrdersView />}
          {currentView === 'warehouse' && <WarehouseView />}
          {currentView === 'stock_ledger' && <StockLedgerView />}
          {currentView === 'goods_receipt' && <GoodsReceiptView />}
          {currentView === 'billing' && <BillingView />}
          {currentView === 'pnl' && <ProfitLossView />}
          {currentView === 'exceptions' && <ExceptionsView />}
          {currentView === 'catalog' && <RetailerCatalogView onOrderPlaced={() => setCurrentView('retailer_orders')} />}
          {currentView === 'retailer_orders' && <RetailerOrdersView />}
          {currentView === 'manufacturer_portal' && <ManufacturerView />}
        </main>
      </div>

      {/* Floating Grounded RAG Assistant Widget */}
      <RagAssistantDrawer role={role} />
    </div>
  );
};

interface SidebarItemProps {
  icon: React.ReactNode;
  label: string;
  active: boolean;
  onClick: () => void;
}

const SidebarItem: React.FC<SidebarItemProps> = ({ icon, label, active, onClick }) => (
  <button
    onClick={onClick}
    className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-sm text-xs transition-colors ${
      active
        ? 'bg-slate-700 text-white font-medium shadow-xs'
        : 'text-slate-300 hover:bg-slate-800 hover:text-white'
    }`}
  >
    {icon}
    <span>{label}</span>
  </button>
);
