import { useCallback, useEffect, useState } from 'react';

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

function systemTheme(): Theme {
  try {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  } catch {
    return 'light';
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

/** Theme state shared across components; the choice is saved per browser. */
export function useTheme() {
  const [theme, setThemeState] = useState<Theme>(() => readStored() ?? systemTheme());

  useEffect(() => {
    apply(theme);
  }, [theme]);

  // Follow the OS setting until the user picks a theme explicitly.
  useEffect(() => {
    let mq: MediaQueryList | null = null;
    try {
      mq = window.matchMedia('(prefers-color-scheme: dark)');
    } catch {
      return;
    }
    const onChange = () => {
      if (!readStored()) setThemeState(mq!.matches ? 'dark' : 'light');
    };
    mq.addEventListener?.('change', onChange);
    const onOther = (e: Event) => setThemeState((e as CustomEvent<Theme>).detail);
    window.addEventListener('channelpro-theme', onOther);
    return () => {
      mq?.removeEventListener?.('change', onChange);
      window.removeEventListener('channelpro-theme', onOther);
    };
  }, []);

  const setTheme = useCallback((t: Theme) => {
    try {
      window.localStorage.setItem(STORAGE_KEY, t);
    } catch {
      /* storage unavailable: theme still applies for this visit */
    }
    setThemeState(t);
  }, []);

  const toggle = useCallback(() => setTheme(currentTheme() === 'dark' ? 'light' : 'dark'), [setTheme]);

  return { theme, setTheme, toggle };
}
