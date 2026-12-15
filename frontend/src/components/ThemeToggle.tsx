import React from 'react';
import { Moon, Sun } from 'lucide-react';
import { useTheme } from '../lib/theme';

/** Segmented light / dark switch. */
export const ThemeToggle: React.FC<{ compact?: boolean }> = ({ compact }) => {
  const { theme, setTheme } = useTheme();
  const btn = (value: 'light' | 'dark', icon: React.ReactNode, label: string) => (
    <button
      type="button"
      onClick={() => setTheme(value)}
      aria-pressed={theme === value}
      title={`${label} theme`}
      className={`theme-toggle-btn inline-flex items-center gap-1 rounded-[2px] ${compact ? 'p-1' : 'px-2 py-1'} mono text-[10.5px] transition-colors ${
        theme === value ? 'is-active' : ''
      }`}
    >
      {icon}
      {!compact && <span className="hidden lg:inline">{label}</span>}
    </button>
  );
  return (
    <div role="group" aria-label="Colour theme" className="theme-toggle inline-flex items-center p-0.5 rounded-sm border shrink-0">
      {btn('light', <Sun size={13} />, 'Light')}
      {btn('dark', <Moon size={13} />, 'Dark')}
    </div>
  );
};
