import React, { lazy, Suspense, useEffect } from 'react';
import { Loader2 } from 'lucide-react';
import { LandingPage } from './components/LandingPage';
import { go, useAddress } from './lib/address';
import { wakeServer } from './lib/wake';
import { session } from './workspace/api';

// The homepage has to open fast on a phone, so the places behind it are separate downloads.
const loadAccount = () => import('./workspace/WorkspaceApp').then((m) => ({ default: m.WorkspaceApp }));
const loadDemo = () => import('./workspace/DemoApp').then((m) => ({ default: m.DemoApp }));
const loadLogin = () => import('./enter/LoginPage').then((m) => ({ default: m.LoginPage }));
const loadTrial = () => import('./enter/TrialPage').then((m) => ({ default: m.TrialPage }));
const WorkspaceApp = lazy(loadAccount);
const DemoApp = lazy(loadDemo);
const LoginPage = lazy(loadLogin);
const TrialPage = lazy(loadTrial);

const PLACES: Record<string, React.ComponentType> = { demo: DemoApp, app: WorkspaceApp, login: LoginPage, 'free-trial': TrialPage };
/** Addresses that people had before, or are likely to type. */
const ALSO: Record<string, string> = { signup: '/free-trial', trial: '/free-trial', register: '/free-trial', signin: '/login' };

const Opening = (
  <div className="ws-app flex items-center justify-center" role="status" aria-label="Opening">
    <Loader2 size={20} className="animate-spin" />
  </div>
);

/** The main page, the live demo, the login, the free trial, or a distributor's own account: the address says which. */
export const App: React.FC = () => {
  const { path, query } = useAddress();

  // While people read, wake the server and fetch what they are likely to open next.
  useEffect(() => {
    void wakeServer();
    const t = window.setTimeout(() => void loadDemo().then(loadLogin).then(loadTrial).then(loadAccount).catch(() => undefined), 1500);
    return () => window.clearTimeout(t);
  }, []);
  // Coming back from the payment page: straight to the shop's bills.
  const paid = !path.length && query.has('paid') && session.get() !== null;
  useEffect(() => {
    if (paid) go(`/app?paid=${encodeURIComponent(query.get('paid')!)}`, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paid]);

  const moved = path[0] === 'app' && path[1] === 'signup' ? ALSO.signup : ALSO[path[0]];
  useEffect(() => {
    if (moved) go(moved + window.location.search, true);
  }, [moved]);

  const Place = paid ? WorkspaceApp : PLACES[path[0]];
  if (moved) return Opening;
  if (Place) {
    return (
      <Suspense fallback={Opening}>
        <Place />
      </Suspense>
    );
  }
  return <LandingPage hasSession={Boolean(session.get())} />;
};
