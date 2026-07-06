import { beforeEach, describe, expect, it } from 'vitest';
import { useToolbarStore, TOOLBAR_STORAGE_KEY } from '@features/shell/toolbarStore';
import { defaultToolbarConfig } from '@features/shell/commandRegistry';

/**
 * Session-only toolbar store (Sprint 6 surface; Sprint 7 persistence model — 013 FR-014). The S6
 * per-browser `persist` behavior is deliberately superseded: toolbar customization persists only
 * inside workspace snapshots. Verifies the default seed, add/hide/reorder transitions, reset,
 * `applyConfig` sanitization (workspace apply), and the retired-key cleanup.
 */
describe('toolbarStore', () => {
  beforeEach(() => {
    localStorage.clear();
    useToolbarStore.getState().resetToDefault();
  });

  it('seeds the shipped default shown set in order (FR-014)', () => {
    expect(useToolbarStore.getState().shown).toEqual(['play', 'stop', 'record', 'select', 'cut']);
  });

  it('adds a command without duplicating, and appends by default (FR-002)', () => {
    const { addButton } = useToolbarStore.getState();
    addButton('save');
    expect(useToolbarStore.getState().shown).toContain('save');
    expect(useToolbarStore.getState().shown.at(-1)).toBe('save');
    addButton('play'); // already shown → no-op
    expect(useToolbarStore.getState().shown.filter((x) => x === 'play')).toHaveLength(1);
  });

  it('hides a shown button; hiding all leaves an empty (valid) toolbar (FR-003/FR-014)', () => {
    useToolbarStore.getState().hideButton('play');
    expect(useToolbarStore.getState().shown).not.toContain('play');
    for (const id of [...useToolbarStore.getState().shown]) useToolbarStore.getState().hideButton(id);
    expect(useToolbarStore.getState().shown).toEqual([]);
  });

  it('reorders one position and clamps at the ends (FR-004)', () => {
    useToolbarStore.getState().reorder('stop', 'up'); // stop swaps with play
    expect(useToolbarStore.getState().shown.slice(0, 2)).toEqual(['stop', 'play']);
    useToolbarStore.getState().reorder('stop', 'up'); // already first → no-op
    expect(useToolbarStore.getState().shown[0]).toBe('stop');
  });

  it('resetToDefault restores the shipped set/order', () => {
    useToolbarStore.getState().addButton('save');
    useToolbarStore.getState().hideButton('play');
    useToolbarStore.getState().resetToDefault();
    expect(useToolbarStore.getState().shown).toEqual(defaultToolbarConfig().shown);
  });

  it('does NOT persist changes — workspaces are the only persistence model (013 FR-014)', () => {
    useToolbarStore.getState().addButton('save');
    expect(localStorage.getItem(TOOLBAR_STORAGE_KEY)).toBeNull();
  });

  it('sets and resets a per-button icon override, and clears all on reset (FR-006)', () => {
    useToolbarStore.getState().setIcon('play', 'star');
    expect(useToolbarStore.getState().iconOverrides.play).toBe('star');
    useToolbarStore.getState().resetIcon('play');
    expect(useToolbarStore.getState().iconOverrides.play).toBeUndefined();
    useToolbarStore.getState().setIcon('cut', 'bookmark');
    useToolbarStore.getState().resetToDefault();
    expect(useToolbarStore.getState().iconOverrides).toEqual({});
  });

  it('applyConfig restores a snapshot config, dropping stale ids/overrides (013 forward-compat)', () => {
    useToolbarStore.getState().applyConfig({
      shown: ['play', 'ghost-command'],
      iconOverrides: { play: 'star', 'ghost-command': 'star', cut: 'not-an-icon' },
    });
    expect(useToolbarStore.getState().shown).toEqual(['play']);
    expect(useToolbarStore.getState().iconOverrides).toEqual({ play: 'star' });
  });
});
