import { useCallback, useEffect, useState } from 'react';
import { melt } from './melt';

export type Theme = 'light' | 'dark';

const STORAGE_KEY = 'channelpro-theme';
const THEME_COLORS: Record<Theme, string> = { light: '#FAFAF7', dark: '#0F1513' };

function readStored(): Theme | null {
  try {
    const v = window.localStorage.getItem(STORAGE_KEY);
    return v === 'light' || v === 'dark' ? v : null;
  } catch {
    return null;
  }
}

export function currentTheme(): Theme {
  return document.documentElement.classList.contains('dark') ? 'dark' : 'light';
}

function apply(theme: Theme) {
  const root = document.documentElement;
  root.classList.toggle('dark', theme === 'dark');
  root.style.colorScheme = theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', THEME_COLORS[theme]);
  window.dispatchEvent(new CustomEvent('channelpro-theme', { detail: theme }));
}

/** Theme state shared across components. Starts light; the user's choice is saved per browser. */
export function useTheme() {
  // Light by default; dark only when the user has chosen it.
  const [theme, setThemeState] = useState<Theme>(() => readStored() ?? 'light');

  useEffect(() => {
    apply(theme);
  }, [theme]);

  // Keep every toggle on the page in sync.
  useEffect(() => {
    const onOther = (e: Event) => setThemeState((e as CustomEvent<Theme>).detail);
    window.addEventListener('channelpro-theme', onOther);
    return () => window.removeEventListener('channelpro-theme', onOther);
  }, []);

  const setTheme = useCallback((t: Theme) => {
    try {
      window.localStorage.setItem(STORAGE_KEY, t);
    } catch {
      /* storage unavailable: theme still applies for this visit */
    }
    // Every switch on the page hears about it, this one too
    melt(() => apply(t));
  }, []);

  const toggle = useCallback(() => setTheme(currentTheme() === 'dark' ? 'light' : 'dark'), [setTheme]);

  return { theme, setTheme, toggle };
}
