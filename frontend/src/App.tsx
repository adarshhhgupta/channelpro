import React, { lazy, Suspense, useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { LandingPage } from './components/LandingPage';
import type { Role } from './DistributorApp';
import type { DemoRole } from './components/WhoSeesWhat';
import { wakeServer } from './lib/wake';
import { session } from './workspace/api';
import type { PlanId } from './workspace/engine';

// The homepage has to open fast on a phone, so the two apps behind it are separate downloads.
const loadWorkspace = () => import('./workspace/WorkspaceApp').then((m) => ({ default: m.WorkspaceApp }));
const loadDistributor = () => import('./DistributorApp').then((m) => ({ default: m.DistributorApp }));
const WorkspaceApp = lazy(loadWorkspace);
const DistributorApp = lazy(loadDistributor);

const Opening = (
  <div className="ws-app flex items-center justify-center" role="status" aria-label="Opening">
    <Loader2 size={20} className="animate-spin" />
  </div>
);

export const App: React.FC = () => {
  const [role, setRole] = useState<Role>('landing');
  // A subscriber's own workspace (sign-up / log-in), separate from the live demo below.
  const [workspace, setWorkspace] = useState<{ start: 'signup' | 'login' | 'demo'; plan?: PlanId; as?: DemoRole } | null>(() =>
    // Coming back from the payment page: go straight to the shop's bills.
    new URLSearchParams(window.location.search).has('paid') && session.get() ? { start: 'login' } : null
  );

  // While people read, wake the server and fetch what they are likely to open next.
  useEffect(() => {
    void wakeServer();
    const t = window.setTimeout(() => void loadWorkspace().then(loadDistributor).catch(() => undefined), 1500);
    return () => window.clearTimeout(t);
  }, []);

  if (workspace) {
    return (
      <Suspense fallback={Opening}>
        <WorkspaceApp
          start={workspace.start}
          plan={workspace.plan}
          demoAs={workspace.as}
          onExit={() => setWorkspace(null)}
          onOpenFullApp={() => { setWorkspace(null); setRole('distributor'); }}
        />
      </Suspense>
    );
  }

  if (role === 'landing') {
    return (
      <LandingPage
        onEnterApp={(r) => setRole((r as Role) || 'distributor')}
        onStartTrial={(plan) => setWorkspace({ start: 'signup', plan })}
        onLogin={() => setWorkspace({ start: 'login' })}
        onTryDemo={(as) => setWorkspace({ start: 'demo', as })}
        hasSession={Boolean(session.get())}
      />
    );
  }

  return (
    <Suspense fallback={Opening}>
      <DistributorApp role={role} setRole={setRole} />
    </Suspense>
  );
};
