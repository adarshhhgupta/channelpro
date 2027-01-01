import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { currentTheme, useTheme } from '../lib/theme';

describe('light and dark', () => {
  beforeEach(() => {
    vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
    localStorage.clear();
    document.documentElement.className = '';
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('starts light', () => {
    expect(renderHook(() => useTheme()).result.current.theme).toBe('light');
    expect(currentTheme()).toBe('light');
  });

  it('remembers the choice for the next visit', () => {
    const first = renderHook(() => useTheme());
    act(() => first.result.current.toggle());
    expect([first.result.current.theme, currentTheme()]).toEqual(['dark', 'dark']);
    first.unmount();
    document.documentElement.className = '';
    expect(renderHook(() => useTheme()).result.current.theme).toBe('dark');
    expect(currentTheme()).toBe('dark');
  });

  it('every switch on the page shows the same', () => {
    const [a, b] = [renderHook(() => useTheme()), renderHook(() => useTheme())];
    act(() => a.result.current.setTheme('dark'));
    expect(b.result.current.theme).toBe('dark');
    act(() => b.result.current.toggle());
    expect([a.result.current.theme, b.result.current.theme]).toEqual(['light', 'light']);
  });

  it('ignores a stored value it does not know', () => {
    localStorage.setItem('channelpro-theme', 'purple');
    expect(renderHook(() => useTheme()).result.current.theme).toBe('light');
  });

  it('still switches when the browser blocks storage', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    const { result } = renderHook(() => useTheme());
    act(() => result.current.toggle());
    expect(result.current.theme).toBe('dark');
  });
});
