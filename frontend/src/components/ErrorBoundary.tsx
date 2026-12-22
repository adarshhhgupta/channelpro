import React from 'react';
import { reportError } from '../workspace/api';

/** Shows a way forward instead of a blank page when a screen breaks, and tells us about it. */
export class ErrorBoundary extends React.Component<{ children: React.ReactNode; compact?: boolean }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(err: Error) {
    // After a new version is published, an open tab asks for files that no longer exist. Reload once.
    if (/dynamically imported module|Importing a module script failed/i.test(err.message)) {
      try {
        if (!sessionStorage.getItem('cp-reloaded')) {
          sessionStorage.setItem('cp-reloaded', '1');
          window.location.reload();
          return;
        }
      } catch {
        /* storage blocked: fall through to the message */
      }
    }
    reportError(err.message, err.stack);
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div role="alert" className={`flex flex-col items-center justify-center gap-3 text-center px-6 ${this.props.compact ? 'py-16' : 'min-h-screen'}`}>
        <div className="text-[16px] font-semibold">This screen ran into a problem</div>
        <p className="text-[13px] opacity-70 max-w-sm">Your data is safe. Reload the page to continue. We have been told about the error.</p>
        <button className="px-4 py-2 rounded-lg bg-[var(--ink)] text-[var(--paper)] text-[13px] font-medium" onClick={() => window.location.reload()}>
          Reload
        </button>
      </div>
    );
  }
}
