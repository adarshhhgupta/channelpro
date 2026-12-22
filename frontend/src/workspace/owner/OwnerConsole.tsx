import React, { lazy, Suspense, useState } from 'react';
import {
  BarChart3, Boxes, ClipboardList, FileText, HelpCircle, History, Home, LayoutGrid, LogOut, Map as MapIcon, Menu, MessageCircle, Settings, ShieldAlert, ShoppingCart, Store, TrendingUp, Truck, Users, Wallet, X,
} from 'lucide-react';
import { ThemeToggle } from '../../components/ThemeToggle';
import type { OwnerView } from '../api';
import { NotificationBell } from '../Notifications';
import { Avatar, useWs } from '../ui';
import { OverviewPage } from './OverviewPage';
import { OrdersPage } from './OrdersPage';
import { InventoryPage } from './InventoryPage';
import { ShopsPage } from './ShopsPage';
import { PurchasesPage } from './PurchasesPage';
import { TeamPage } from './TeamPage';
import { TasksPage } from './TasksPage';
import { MoneyPage } from './MoneyPage';
import { ReportsPage } from './ReportsPage';
import { SettingsPage } from './SettingsPage';
import { LegacyScreen, LEGACY_GROUPS, type LegacyItem } from '../../components/LegacyScreen';
import { ErrorBoundary } from '../../components/ErrorBoundary';
import { Loading } from './useReport';
import { DistributorProvider } from '../../context/DistributorContext';
import { ToastNotification } from '../../components/ToastNotification';
import { RagAssistantDrawer } from '../../components/RagAssistantDrawer';

// Loaded only when opened, so the console starts as quickly as before.
const ForecastPage = lazy(() => import('./ForecastPage').then((m) => ({ default: m.ForecastPage })));
const RoutesPage = lazy(() => import('./RoutesPage').then((m) => ({ default: m.RoutesPage })));
const RiskPage = lazy(() => import('./RiskPage').then((m) => ({ default: m.RiskPage })));
const AskPage = lazy(() => import('./AskPage').then((m) => ({ default: m.AskPage })));
const WhatsAppPage = lazy(() => import('./WhatsAppPage').then((m) => ({ default: m.WhatsAppPage })));
const HistoryPage = lazy(() => import('./HistoryPage').then((m) => ({ default: m.HistoryPage })));

const LEGACY_BY_ID: Record<string, LegacyItem> = Object.fromEntries(
  LEGACY_GROUPS.flatMap((g) => g.items).map((i) => [i.id, i]),
);

export type OwnerPage = 'overview' | 'orders' | 'inventory' | 'shops' | 'purchases' | 'team' | 'tasks' | 'money' | 'reports' | 'settings' | 'forecast' | 'routes' | 'risk' | 'ask' | 'whatsapp' | 'history';

export const useOwner = () => {
  const ws = useWs();
  return { ...ws, view: ws.view as OwnerView };
};

const LINK_TO_PAGE: Record<string, OwnerPage> = {
  orders: 'orders',
  retailers: 'shops',
  inventory: 'inventory',
  purchases: 'purchases',
  money: 'money',
  tasks: 'tasks',
  reports: 'reports',
  whatsapp: 'whatsapp',
};

export const OwnerConsole: React.FC<{ onExit: () => void; onOpenFullApp?: () => void }> = ({ onExit, onOpenFullApp }) => {
  const { view, logout } = useOwner();
  const [page, setPage] = useState<OwnerPage>('overview');
  const [menu, setMenu] = useState(false);
  // A classic ChannelPro screen (forecast, books, returns…) open inside the demo workspace.
  const [legacy, setLegacy] = useState<LegacyItem | null>(null);
  const d = view.dashboard;
  const showClassic = view.tenant.isDemo;

  const nav: { group: string; items: { id: OwnerPage; label: string; icon: React.ReactNode; badge?: number }[] }[] = [
    { group: '', items: [{ id: 'overview', label: 'Overview', icon: <Home size={16} /> }] },
    {
      group: 'Sell',
      items: [
        { id: 'orders', label: 'Orders', icon: <ShoppingCart size={16} />, badge: d.ordersToApprove },
        { id: 'whatsapp', label: 'WhatsApp orders', icon: <MessageCircle size={16} />, badge: view.messages.filter((m) => m.status === 'needs_review' || m.status === 'unknown_sender').length },
        { id: 'routes', label: 'Delivery routes', icon: <MapIcon size={16} /> },
        { id: 'shops', label: 'Retail shops', icon: <Store size={16} /> },
      ],
    },
    {
      group: 'Stock',
      items: [
        { id: 'inventory', label: 'Products & godowns', icon: <Boxes size={16} />, badge: d.lowStock.length },
        { id: 'forecast', label: 'Forecast & reorder', icon: <TrendingUp size={16} /> },
        { id: 'purchases', label: 'Manufacturers', icon: <Truck size={16} /> },
      ],
    },
    {
      group: 'People',
      items: [
        { id: 'team', label: 'Team & attendance', icon: <Users size={16} /> },
        { id: 'tasks', label: 'Tasks', icon: <ClipboardList size={16} /> },
        { id: 'reports', label: 'Day reports', icon: <FileText size={16} /> },
      ],
    },
    {
      group: 'Owner only',
      items: [
        { id: 'money', label: 'Money & profit', icon: <Wallet size={16} /> },
        { id: 'risk', label: 'Risk alerts', icon: <ShieldAlert size={16} /> },
        { id: 'ask', label: 'Ask a question', icon: <HelpCircle size={16} /> },
        { id: 'history', label: 'Change history', icon: <History size={16} /> },
        { id: 'settings', label: 'Settings & plan', icon: <Settings size={16} /> },
      ],
    },
  ];

  const go = (p: OwnerPage) => {
    setLegacy(null);
    setPage(p);
    setMenu(false);
    window.scrollTo({ top: 0 });
  };

  const openLegacy = (id: string) => {
    setLegacy(LEGACY_BY_ID[id] ?? { id, label: id, role: 'distributor' });
    setMenu(false);
    window.scrollTo({ top: 0 });
  };

  const t = view.tenant;
  const banner = t.trialExpired
    ? { tone: 'bad', text: `Your free trial has ended. Your data is safe; choose a plan to keep adding new work.` }
    : t.trialDaysLeft !== null && t.trialDaysLeft <= 5
    ? { tone: 'warn', text: `${t.trialDaysLeft} day${t.trialDaysLeft === 1 ? '' : 's'} left in your free trial.` }
    : null;

  const sidebar = (
    <nav className="flex flex-col h-full">
      <div className="px-4 pt-5 pb-4 border-b border-[var(--line)]">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 border-[1.5px] border-[var(--accent)] flex items-center justify-center mono text-[11px] font-bold text-[var(--accent)]">C</div>
          <div className="min-w-0">
            <div className="font-semibold text-[13.5px] truncate">{t.companyName}</div>
            <div className="text-[11px] ws-muted truncate">{t.planInfo.name} plan{t.status === 'trial' && !t.isDemo ? ' · trial' : ''}{t.isDemo ? ' · demo' : ''}</div>
          </div>
        </div>
      </div>
      <div className="flex-1 overflow-y-auto px-3 py-3 space-y-4">
        {nav.map((g) => (
          <div key={g.group || 'top'}>
            {g.group && <div className="px-2.5 pb-1.5 text-[10.5px] uppercase tracking-wider ws-faint font-semibold">{g.group}</div>}
            <div className="space-y-0.5">
              {g.items.map((i) => (
                <button key={i.id} onClick={() => go(i.id)} className={`ws-nav-item ${!legacy && page === i.id ? 'is-active' : ''}`}>
                  {i.icon}
                  <span className="flex-1 text-left">{i.label}</span>
                  {i.badge ? <span className={`text-[11px] px-1.5 rounded-full ${page === i.id ? 'bg-[var(--paper)] text-[var(--ink)]' : 'bg-[var(--amber-soft)] text-[var(--amber)]'}`}>{i.badge}</span> : null}
                </button>
              ))}
            </div>
          </div>
        ))}
        {showClassic && (
          <div className="pt-2 border-t border-[var(--line)] space-y-4">
            <div className="px-2.5 pt-2 text-[10.5px] uppercase tracking-wider font-semibold text-[var(--accent)]">All ChannelPro tools</div>
            {LEGACY_GROUPS.map((g) => (
              <div key={g.group}>
                <div className="px-2.5 pb-1.5 text-[10.5px] uppercase tracking-wider ws-faint font-semibold">{g.group}</div>
                <div className="space-y-0.5">
                  {g.items.map((i) => (
                    <button key={i.id} onClick={() => openLegacy(i.id)} className={`ws-nav-item ${legacy?.id === i.id ? 'is-active' : ''}`}>
                      <span className="w-4 flex justify-center"><span className="w-1.5 h-1.5 rounded-full bg-current opacity-50" /></span>
                      <span className="flex-1 text-left">{i.label}</span>
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
      {onOpenFullApp && !showClassic && (
        <div className="px-3 pt-3">
          <button onClick={onOpenFullApp} className="w-full text-left rounded-md border border-[var(--line)] px-3 py-2.5 hover:bg-[var(--panel-2)] transition-colors">
            <div className="text-[12.5px] font-medium flex items-center gap-1.5"><LayoutGrid size={14} /> All ChannelPro tools</div>
            <div className="text-[11px] ws-muted mt-0.5 leading-snug">Forecast, auto-reorder, WhatsApp orders, clearance, receivables, Tally-style books</div>
          </button>
        </div>
      )}
      <div className="p-3 border-t border-[var(--line)]">
        <div className="flex items-center gap-2.5 px-1.5">
          <Avatar name={view.me.name} />
          <div className="min-w-0 flex-1">
            <div className="text-[13px] font-medium truncate">{view.me.name}</div>
            <div className="text-[11px] ws-muted truncate">Owner · {t.code}</div>
          </div>
          <button onClick={logout} className="ws-btn ws-btn-ghost ws-btn-sm" title="Log out" aria-label="Log out">
            <LogOut size={15} />
          </button>
        </div>
      </div>
    </nav>
  );

  const titles: Record<OwnerPage, string> = {
    overview: 'Overview',
    orders: 'Orders',
    inventory: 'Products & godowns',
    shops: 'Retail shops',
    purchases: 'Manufacturers',
    team: 'Team & attendance',
    tasks: 'Tasks',
    money: 'Money & profit',
    reports: 'Day reports',
    settings: 'Settings & plan',
    forecast: 'Forecast & reorder',
    routes: 'Delivery routes',
    risk: 'Risk alerts',
    ask: 'Ask a question',
    whatsapp: 'WhatsApp orders',
    history: 'Change history',
  };

  const consoleUi = (
    <div className="min-h-screen md:grid md:grid-cols-[248px_1fr]">
      <aside className="hidden md:block sticky top-0 h-screen bg-[var(--panel)] border-r border-[var(--line)]">{sidebar}</aside>
      {menu && (
        <div className="fixed inset-0 z-[70] md:hidden" onClick={() => setMenu(false)}>
          <div className="absolute inset-0 bg-black/40" />
          <aside className="absolute left-0 top-0 bottom-0 w-[270px] bg-[var(--panel)] shadow-2xl ws-fade-in" onClick={(e) => e.stopPropagation()}>
            <button onClick={() => setMenu(false)} className="absolute right-2 top-3 ws-btn ws-btn-ghost ws-btn-sm" aria-label="Close menu">
              <X size={16} />
            </button>
            {sidebar}
          </aside>
        </div>
      )}
      <div className="min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 h-14 px-3 sm:px-6 flex items-center justify-between gap-3 bg-[var(--panel)]/90 backdrop-blur border-b border-[var(--line)]">
          <div className="flex items-center gap-2 min-w-0">
            <button onClick={() => setMenu(true)} className="md:hidden ws-btn ws-btn-ghost ws-btn-sm" aria-label="Open menu">
              <Menu size={18} />
            </button>
            <span className="font-medium text-[14px] truncate">{legacy ? legacy.label : titles[page]}</span>
          </div>
          <div className="flex items-center gap-1.5">
            <button onClick={() => go('orders')} className="ws-btn ws-btn-sm hidden sm:inline-flex">
              <ShoppingCart size={14} /> New order
            </button>
            <button onClick={onExit} className="ws-btn ws-btn-ghost ws-btn-sm hidden sm:inline-flex" title="ChannelPro home">
              <BarChart3 size={15} />
            </button>
            <ThemeToggle compact />
            <NotificationBell onOpenLink={(l) => LINK_TO_PAGE[l] && go(LINK_TO_PAGE[l])} />
          </div>
        </header>
        {banner && (
          <div className={`px-4 sm:px-6 py-2 text-[12.5px] border-b ${banner.tone === 'bad' ? 'bg-[var(--red-soft)] text-[var(--red)] border-[var(--red-soft)]' : 'bg-[var(--amber-soft)] text-[var(--amber)] border-[var(--amber-soft)]'}`}>
            {banner.text}{' '}
            <button onClick={() => go('settings')} className="underline font-medium">See plans</button>
          </div>
        )}
        {legacy ? (
          <main className="flex-1 w-full max-w-[1240px] mx-auto px-3 sm:px-6 py-5 sm:py-7 pb-28 ws-fade-in" key={legacy.id}>
            <LegacyScreen view={legacy.id} role={legacy.role} onNavigate={openLegacy} />
          </main>
        ) : (
        <main className="flex-1 w-full max-w-[1240px] mx-auto px-3 sm:px-6 py-5 sm:py-7 ws-fade-in" key={page}>
          {page === 'overview' && <OverviewPage go={go} />}
          {page === 'orders' && <OrdersPage />}
          {page === 'inventory' && <InventoryPage />}
          {page === 'shops' && <ShopsPage />}
          {page === 'purchases' && <PurchasesPage />}
          {page === 'team' && <TeamPage />}
          {page === 'tasks' && <TasksPage />}
          {page === 'money' && <MoneyPage />}
          {page === 'reports' && <ReportsPage />}
          {page === 'settings' && <SettingsPage />}
          <ErrorBoundary compact>
            <Suspense fallback={<Loading />}>
              {page === 'forecast' && <ForecastPage />}
              {page === 'routes' && <RoutesPage />}
              {page === 'risk' && <RiskPage />}
              {page === 'ask' && <AskPage />}
              {page === 'whatsapp' && <WhatsAppPage goSettings={() => go('settings')} />}
              {page === 'history' && <HistoryPage />}
            </Suspense>
          </ErrorBoundary>
        </main>
        )}
      </div>
    </div>
  );

  if (!showClassic) return consoleUi;
  return (
    <DistributorProvider activeRole={legacy?.role ?? 'distributor'}>
      {consoleUi}
      {legacy && (
        <>
          <ToastNotification />
          <RagAssistantDrawer role={legacy.role} />
        </>
      )}
    </DistributorProvider>
  );
};
