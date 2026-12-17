import { useCallback, useEffect, useRef, useState } from 'react';
import { useDistributor } from '../context/DistributorContext';
import { booksApi } from './api';
import type { BooksCommandName, BooksReportName } from './accounts.engine';
import { demoBooks } from './demoBooks';

export type DataMode = 'live' | 'demo';

/** One client for the books: the backend in live mode, the in-browser engine in demo mode. */
export function booksClient(mode: DataMode) {
  return {
    mode,
    async report<T>(name: BooksReportName, params: Record<string, unknown> = {}): Promise<T> {
      if (mode === 'live') {
        return name === 'bankMatch' ? booksApi.reportPost<T>(name, params) : booksApi.report<T>(name, params);
      }
      return demoBooks.report<T>(name, params);
    },
    async text(name: 'tallyXml' | 'dayBookCsv', params: Record<string, unknown> = {}): Promise<string> {
      if (mode === 'live') return booksApi.text(name, params);
      return demoBooks.report<string>(name, params);
    },
    async command<T>(name: BooksCommandName, body: unknown): Promise<{ result: T; effects: string[] }> {
      if (mode === 'live') return booksApi.command<T>(name, body);
      return demoBooks.command<T>(name, body);
    },
  };
}

export type BooksClient = ReturnType<typeof booksClient>;

/** Load a report, reload on demand or when the data mode changes. */
export function useBooksReport<T>(name: BooksReportName, params: Record<string, unknown> = {}) {
  const { dataMode } = useDistributor();
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const key = JSON.stringify(params);
  const latest = useRef(0);

  const reload = useCallback(async () => {
    const id = ++latest.current;
    setLoading(true);
    try {
      const res = await booksClient(dataMode).report<T>(name, JSON.parse(key));
      if (id === latest.current) {
        setData(res);
        setError(null);
      }
    } catch (err) {
      if (id === latest.current) setError(err instanceof Error ? err.message : String(err));
    } finally {
      if (id === latest.current) setLoading(false);
    }
  }, [dataMode, name, key]);

  useEffect(() => {
    void reload();
  }, [reload]);

  return { data, error, loading, reload };
}

export function useBooks() {
  const { dataMode, showToast } = useDistributor();
  const client = booksClient(dataMode);
  /** Run a command, toast the outcome, return the result (or null on failure). */
  const run = async <T,>(name: BooksCommandName, body: unknown, success?: string | ((r: T) => string)): Promise<T | null> => {
    try {
      const out = await client.command<T>(name, body);
      if (success) showToast(typeof success === 'function' ? success(out.result) : success);
      return out.result;
    } catch (err) {
      showToast(err instanceof Error ? err.message : String(err));
      return null;
    }
  };
  return { client, run, dataMode, showToast };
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
