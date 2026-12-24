import React, { lazy, Suspense, useEffect } from 'react';
import { Loader2 } from 'lucide-react';
import { LandingPage } from './components/LandingPage';
import { go, useAddress } from './lib/address';
import { wakeServer } from './lib/wake';
import { session } from './workspace/api';

// The homepage has to open fast on a phone, so the two places behind it are separate downloads.
const loadAccount = () => import('./workspace/WorkspaceApp').then((m) => ({ default: m.WorkspaceApp }));
const loadDemo = () => import('./workspace/DemoApp').then((m) => ({ default: m.DemoApp }));
const WorkspaceApp = lazy(loadAccount);
const DemoApp = lazy(loadDemo);

const Opening = (
  <div className="ws-app flex items-center justify-center" role="status" aria-label="Opening">
    <Loader2 size={20} className="animate-spin" />
  </div>
);

/** The main page, the live demo, or a distributor's own account: the address says which. */
export const App: React.FC = () => {
  const { path, query } = useAddress();

  // While people read, wake the server and fetch what they are likely to open next.
  useEffect(() => {
    void wakeServer();
    const t = window.setTimeout(() => void loadDemo().then(loadAccount).catch(() => undefined), 1500);
    return () => window.clearTimeout(t);
  }, []);
  // Coming back from the payment page: straight to the shop's bills.
  const paid = !path.length && query.has('paid') && session.get() !== null;
  useEffect(() => {
    if (paid) go(`/app?paid=${encodeURIComponent(query.get('paid')!)}`, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paid]);

  if (path[0] === 'demo' || path[0] === 'app' || paid) {
    return <Suspense fallback={Opening}>{path[0] === 'demo' ? <DemoApp /> : <WorkspaceApp />}</Suspense>;
  }
  return <LandingPage hasSession={Boolean(session.get())} />;
};
