import { useCallback, useEffect, useState } from 'react';
import { useDistributor } from '../context/DistributorContext';
import type { BooksCommandName, BooksReportName } from './accounts.engine';
import { demoBooks } from './demoBooks';

const why = (err: unknown) => (err instanceof Error ? err.message : String(err));

/** A report from the sample books, made again on demand or when its parameters change. */
export function useBooksReport<T>(name: BooksReportName, params: Record<string, unknown> = {}) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const key = JSON.stringify(params);

  const reload = useCallback(async () => {
    try {
      setData(demoBooks.report<T>(name, JSON.parse(key)));
      setError(null);
    } catch (err) {
      setError(why(err));
    }
    setLoading(false);
  }, [name, key]);
  useEffect(() => void reload(), [reload]);

  return { data, error, loading, reload };
}

export function useBooks() {
  const { showToast } = useDistributor();
  /** Runs a command, says how it went, and returns the result (or null on failure). */
  const run = async <T,>(name: BooksCommandName, body: unknown, success?: string | ((r: T) => string)): Promise<T | null> => {
    try {
      const { result } = demoBooks.command<T>(name, body);
      if (success) showToast(typeof success === 'function' ? success(result) : success);
      return result;
    } catch (err) {
      showToast(why(err));
      return null;
    }
  };
  return { client: demoBooks, run, showToast };
}

/** Save text as a file in the browser. */
export function downloadText(filename: string, text: string, type = 'text/plain'): void {
  const blob = new Blob([text], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
