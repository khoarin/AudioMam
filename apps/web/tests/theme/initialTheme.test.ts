import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resolveInitialTheme } from '@features/theme/resolveInitialTheme';
import { THEME_STORAGE_KEY } from '@features/theme/themeStore';

function mockPrefersDark(matches: boolean) {
  vi.spyOn(globalThis, 'matchMedia').mockImplementation(
    (query: string) => ({ matches, media: query }) as MediaQueryList,
  );
}

describe('resolveInitialTheme', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => vi.restoreAllMocks());

  it('returns a stored explicit preference', () => {
    localStorage.setItem(THEME_STORAGE_KEY, JSON.stringify({ state: { preference: 'dark' }, version: 0 }));
    mockPrefersDark(false);
    expect(resolveInitialTheme()).toBe('dark');
  });

  it('falls back to the OS preference when unset', () => {
    mockPrefersDark(true);
    expect(resolveInitialTheme()).toBe('dark');
    mockPrefersDark(false);
    expect(resolveInitialTheme()).toBe('light');
  });

  it('falls back to light when the stored value is missing or invalid', () => {
    mockPrefersDark(false);
    expect(resolveInitialTheme()).toBe('light');
    localStorage.setItem(THEME_STORAGE_KEY, 'not-json');
    expect(resolveInitialTheme()).toBe('light');
  });
});
