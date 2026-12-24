import React, { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { ErrorBoundary } from '../../components/ErrorBoundary';
import { LogoMark } from '../../components/Logo';
import { go as goTo, Link, useAddress } from '../../lib/address';
import type { OwnerView } from '../api';
import { Avatar, LogOutButton, useWs } from '../ui';
import { WakingNote } from '../WakingNote';
import { CommandBar, useSearchKey } from './CommandBar';
import { useForms } from './Forms';
import { OverviewPage } from './OverviewPage';
import { OrdersPage } from './OrdersPage';
import { GROUPS, type OwnerPage, PAGES } from './pages';
import { InventoryPage } from './InventoryPage';
import { CodeReminder } from './MyLogin';
import { ShopsPage } from './ShopsPage';
import { PurchasesPage } from './PurchasesPage';
import { TeamPage } from './TeamPage';
import { TasksPage } from './TasksPage';
import { MoneyPage } from './MoneyPage';
import { ReportsPage } from './ReportsPage';
import { SettingsPage } from './SettingsPage';
import { TopBar } from './TopBar';
import { YardPage } from './YardPage';
import { Loading } from './useReport';
import { type Where, yardAddress } from './useYard';

// Loaded only when opened, so the console starts quickly. These pages also need the server to think.
const NEEDS_SERVER: OwnerPage[] = ['forecast', 'routes', 'risk', 'ask', 'whatsapp', 'history'];
const ForecastPage = lazy(() => import('./ForecastPage').then((m) => ({ default: m.ForecastPage })));
const RoutesPage = lazy(() => import('./RoutesPage').then((m) => ({ default: m.RoutesPage })));
const RiskPage = lazy(() => import('./RiskPage').then((m) => ({ default: m.RiskPage })));
const AskPage = lazy(() => import('./AskPage').then((m) => ({ default: m.AskPage })));
const WhatsAppPage = lazy(() => import('./WhatsAppPage').then((m) => ({ default: m.WhatsAppPage })));
const HistoryPage = lazy(() => import('./HistoryPage').then((m) => ({ default: m.HistoryPage })));
const PreviewPage = lazy(() => import('./PreviewPage').then((m) => ({ default: m.PreviewPage })));

/** Shown only in the live demo: tools that are not part of a distributor's own account yet. */
const PREVIEW: Record<string, string> = { books: 'Tally-style books', invoices: 'GST invoices', reminders: 'Payment reminders', returns: 'Damage returns', clearance: 'Near-expiry clearance' };

export type { OwnerPage };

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

export const OwnerConsole: React.FC = () => {
  const { view } = useOwner();
  // Every page has its own address: /app/orders, or /demo/orders in the live demo.
  const { path } = useAddress();
  const here = path[1] || 'overview';
  const page = PAGES.find((p) => p.id === here)?.id ?? 'overview';
  const preview = view.tenant.isDemo && Object.keys(PREVIEW).includes(here) ? here : null;
  const [menu, setMenu] = useState(false);
  const [finding, setFinding] = useState(false);
  const find = useCallback(() => setFinding(true), []);
  useSearchKey(find);
  const forms = useForms();
  const inYard = page === 'yard' && !preview;
  // Something pressed in one page can open another. The keyboard goes along, instead of starting at the top again.
  const main = useRef<HTMLElement>(null);
  const shown = useRef(here);
  useEffect(() => {
    if (shown.current !== here && document.activeElement === document.body) main.current?.focus({ preventScroll: true });
    shown.current = here;
  }, [here]);
  const d = view.dashboard;

  const badges: Partial<Record<OwnerPage, number>> = {
    orders: d.ordersToApprove,
    whatsapp: view.messages.filter((m) => m.status === 'needs_review' || m.status === 'unknown_sender').length,
    inventory: d.lowStock.length,
  };

  const go = (p: string, replace = false) => {
    goTo(`/${path[0] || 'app'}${p === 'overview' ? '' : `/${p}`}`, replace);
    setMenu(false);
  };
  /** Wherever a task is done: in a form that opens right here, on a page, or at a place in the yard. */
  const open = (to: Where) => ('form' in to ? forms.show(to.form) : go('page' in to ? to.page : yardAddress(to.at, to.on)));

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
          <Link href="/" title="ChannelPro home" aria-label="ChannelPro home" className="[--logo-back:var(--panel)]">
            <LogoMark size={36} />
          </Link>
          <div className="min-w-0">
            <div className="font-semibold text-[13.5px] truncate">{t.companyName}</div>
            <div className="text-[11px] ws-muted truncate">{t.planInfo.name} plan{t.status === 'trial' && !t.isDemo ? ' · trial' : ''}{t.isDemo ? ' · demo' : ''}</div>
          </div>
        </div>
      </div>
      <div className="flex-1 overflow-y-auto px-3 py-3 space-y-4">
        {GROUPS.map((g) => (
          <div key={g.group || 'top'}>
            {g.group && <div className="px-2.5 pb-1.5 text-[10.5px] uppercase tracking-wider ws-faint font-semibold">{g.group}</div>}
            <div className="space-y-0.5">
              {g.pages.map((i) => (
                <button key={i.id} onClick={() => go(i.id)} className={`ws-nav-item ${!preview && page === i.id ? 'is-active' : ''}`} aria-current={!preview && page === i.id ? 'page' : undefined}>
                  {i.icon}
                  <span className="flex-1 text-left">{i.label}</span>
                  {badges[i.id] ? <span className={`text-[11px] px-1.5 rounded-full ${!preview && page === i.id ? 'bg-[var(--paper)] text-[var(--ink)]' : 'bg-[var(--amber-soft)] text-[var(--amber)]'}`}>{badges[i.id]}</span> : null}
                </button>
              ))}
            </div>
          </div>
        ))}
        {view.tenant.isDemo && (
          <div className="pt-4 border-t border-[var(--line)]">
            <div className="px-2.5 pb-1.5 text-[10.5px] uppercase tracking-wider ws-faint font-semibold">Coming next</div>
            <div className="space-y-0.5">
              {Object.entries(PREVIEW).map(([id, label]) => (
                <button key={id} onClick={() => go(id)} className={`ws-nav-item ${preview === id ? 'is-active' : ''}`} aria-current={preview === id ? 'page' : undefined}>
                  <span className="w-4 flex justify-center"><span className="w-1.5 h-1.5 rounded-full bg-current opacity-50" /></span>
                  <span className="flex-1 text-left">{label}</span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
      <div className="p-3 border-t border-[var(--line)]">
        <div className="flex items-center gap-2.5 px-1.5">
          <Avatar name={view.me.name} />
          <div className="min-w-0 flex-1">
            <div className="text-[13px] font-medium truncate">{view.me.name}</div>
            <div className="text-[11px] ws-muted truncate">Owner · {t.code}</div>
          </div>
          <LogOutButton />
        </div>
      </div>
    </nav>
  );

  return (
    <div className={`${inYard ? 'yard-shell' : 'min-h-[calc(100vh-var(--bar,0px))]'} md:grid md:grid-cols-[248px_1fr]`}>
      <aside className="hidden md:block sticky top-[var(--bar,0px)] h-[calc(100vh-var(--bar,0px))] bg-[var(--panel)] border-r border-[var(--line)]">{sidebar}</aside>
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
      <div className={`min-w-0 flex flex-col ${inYard ? 'yard-column' : ''}`}>
        <TopBar
          title={preview ? PREVIEW[preview] : PAGES.find((p) => p.id === page)!.label}
          group={preview ? 'Coming next' : GROUPS.find((g) => g.pages.some((p) => p.id === page))!.group}
          onMenu={() => setMenu(true)}
          onSearch={find}
          open={open}
          go={go}
          onLink={(l) => LINK_TO_PAGE[l] && go(LINK_TO_PAGE[l])}
        />
        {banner && (
          <div className={`px-4 sm:px-6 py-2 text-[12.5px] border-b ${banner.tone === 'bad' ? 'bg-[var(--red-soft)] text-[var(--red)] border-[var(--red-soft)]' : 'bg-[var(--amber-soft)] text-[var(--amber)] border-[var(--amber-soft)]'}`}>
            {banner.text}{' '}
            <button onClick={() => go('settings')} className="underline font-medium">See plans</button>
          </div>
        )}
        {!banner && <CodeReminder />}
        {inYard ? (
          <main ref={main} tabIndex={-1} className="flex flex-1 min-h-0 outline-none ws-page-in">
            <YardPage go={go} open={open} />
          </main>
        ) : (
          <main ref={main} tabIndex={-1} className={`flex-1 w-full outline-none ${page === 'overview' ? 'max-w-[1560px]' : 'max-w-[1240px]'} mx-auto px-3 sm:px-6 py-5 sm:py-7 ws-page-in`} key={preview || page}>
            {preview && (
              <ErrorBoundary compact>
                <Suspense fallback={<Loading />}>
                  <PreviewPage tool={preview} />
                </Suspense>
              </ErrorBoundary>
            )}
            {!preview && <Page page={page} go={go} open={open} />}
          </main>
        )}
      </div>
      {forms.node}
      {finding && <CommandBar onClose={() => setFinding(false)} open={open} />}
    </div>
  );
};

const Page: React.FC<{ page: OwnerPage; go: (p: OwnerPage) => void; open: (to: Where) => void }> = ({ page, go, open }) => (
  <>
    {page === 'overview' && <OverviewPage go={go} open={open} />}
    {page === 'orders' && <OrdersPage />}
    {page === 'inventory' && <InventoryPage />}
    {page === 'shops' && <ShopsPage />}
    {page === 'purchases' && <PurchasesPage />}
    {page === 'team' && <TeamPage />}
    {page === 'tasks' && <TasksPage />}
    {page === 'money' && <MoneyPage />}
    {page === 'reports' && <ReportsPage />}
    {page === 'settings' && <SettingsPage />}
    {NEEDS_SERVER.includes(page) && (
      <div className="empty:hidden max-w-md mb-5">
        <WakingNote meanwhile="This page needs it and goes on by itself. All the others already work." />
      </div>
    )}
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
  </>
);
