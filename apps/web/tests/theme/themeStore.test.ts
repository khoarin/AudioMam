import { beforeEach, describe, expect, it } from 'vitest';
import { useThemeStore, THEME_STORAGE_KEY } from '@features/theme/themeStore';

describe('themeStore', () => {
  beforeEach(() => {
    localStorage.clear();
    useThemeStore.setState({ preference: undefined });
  });

  it('is unset by default (effective theme follows the OS until the first toggle)', () => {
    expect(useThemeStore.getState().preference).toBeUndefined();
  });

  it('records an explicit light/dark preference', () => {
    useThemeStore.getState().setPreference('dark');
    expect(useThemeStore.getState().preference).toBe('dark');
    useThemeStore.getState().setPreference('light');
    expect(useThemeStore.getState().preference).toBe('light');
  });

  it('persists the preference under the audiomam-theme key', () => {
    useThemeStore.getState().setPreference('dark');
    const raw = localStorage.getItem(THEME_STORAGE_KEY);
    expect(raw).toBeTruthy();
    expect(JSON.parse(raw!).state.preference).toBe('dark');
  });
});
