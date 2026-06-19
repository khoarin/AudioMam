import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import { useApplyTheme } from '@features/theme/useApplyTheme';
import { useThemeStore } from '@features/theme/themeStore';

let osChange: ((e: Partial<MediaQueryListEvent>) => void) | undefined;

function mockMatchMedia(matches: boolean) {
  vi.spyOn(globalThis, 'matchMedia').mockImplementation(
    (query: string) =>
      ({
        matches,
        media: query,
        addEventListener: (_: string, l: (e: Partial<MediaQueryListEvent>) => void) => {
          osChange = l;
        },
        removeEventListener: () => {
          osChange = undefined;
        },
      }) as unknown as MediaQueryList,
  );
}

describe('useApplyTheme', () => {
  beforeEach(() => {
    localStorage.clear();
    useThemeStore.setState({ preference: undefined });
    delete document.documentElement.dataset.theme;
    osChange = undefined;
  });
  afterEach(() => vi.restoreAllMocks());

  it('applies the explicit preference to <html data-theme>', () => {
    mockMatchMedia(false);
    useThemeStore.setState({ preference: 'dark' });
    renderHook(() => useApplyTheme());
    expect(document.documentElement.dataset.theme).toBe('dark');
  });

  it('follows the OS preference while unset', () => {
    mockMatchMedia(true); // OS prefers dark
    renderHook(() => useApplyTheme());
    expect(document.documentElement.dataset.theme).toBe('dark');
  });

  it('reacts to live OS changes only while unset', () => {
    mockMatchMedia(false);
    renderHook(() => useApplyTheme());
    expect(document.documentElement.dataset.theme).toBe('light');
    // Simulate the OS switching to dark while no explicit choice exists.
    osChange?.({ matches: true });
    expect(document.documentElement.dataset.theme).toBe('dark');
  });

  it('ignores the OS once an explicit choice exists', () => {
    mockMatchMedia(true); // OS prefers dark
    useThemeStore.setState({ preference: 'light' });
    renderHook(() => useApplyTheme());
    expect(document.documentElement.dataset.theme).toBe('light');
    // No OS listener should have been registered for the explicit case.
    expect(osChange).toBeUndefined();
  });
});
