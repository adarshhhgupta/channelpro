import React, { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { useServer, wakeServer } from '../lib/wake';

/** Explains a long first wait. Shows nothing when the server answers quickly, as it usually does. */
export const WakingNote: React.FC<{ meanwhile: string }> = ({ meanwhile }) => {
  const server = useServer();
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    setSlow(false);
    if (server !== 'waking') return;
    const t = window.setTimeout(() => setSlow(true), 1200);
    return () => window.clearTimeout(t);
  }, [server]);

  if (server === 'down') {
    return (
      <div role="alert" className="rounded-lg border border-[var(--red)] bg-[var(--red-soft)] text-[var(--red)] text-[13px] px-3 py-2 flex items-center justify-between gap-3">
        <span>Cannot reach ChannelPro. Check your internet connection.</span>
        <button type="button" className="ws-btn ws-btn-sm" onClick={() => void wakeServer()}>
          Try again
        </button>
      </div>
    );
  }
  if (!slow) return null;
  return (
    <div role="status" className="ws-card p-3.5 ws-fade-in text-left">
      <div className="flex items-center gap-2 text-[13px] font-medium">
        <Loader2 size={14} className="animate-spin" /> Starting the server…
      </div>
      <p className="text-[12.5px] ws-muted mt-1">It rests when nobody is using it, so the first visit can take up to a minute. {meanwhile}</p>
      <div className="ws-bar mt-2.5" aria-hidden>
        <span className="ws-waking" />
      </div>
    </div>
  );
};
