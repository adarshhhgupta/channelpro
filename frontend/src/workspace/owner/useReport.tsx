import React, { useCallback, useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { Card, Empty } from '../ui';

export const Loading: React.FC<{ text?: string }> = ({ text = 'Loading…' }) => (
  <div className="flex items-center justify-center gap-2 py-16 ws-muted text-[13px]" role="status">
    <Loader2 size={16} className="animate-spin" /> {text}
  </div>
);

/** Loads something from the server and keeps the three states (loading, failed, ready) in one place. */
export function useReport<T>(load: () => Promise<T>) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const reload = useCallback(() => {
    setError(null);
    load().then(setData).catch((e) => setError(e instanceof Error ? e.message : 'Something went wrong'));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(reload, [reload]);
  return { data, error, reload, setData };
}

export const LoadError: React.FC<{ message: string; retry: () => void }> = ({ message, retry }) => (
  <Card>
    <Empty title="Could not load this" body={message} action={<button className="ws-btn ws-btn-sm" onClick={retry}>Try again</button>} />
  </Card>
);
