import { create } from 'zustand';
import { defaultToolbarConfig, isCommandId, toolbarCatalog } from './commandRegistry';
import { isIconId } from './iconRegistry';
import type { CommandId, IconId, ToolbarConfig } from './types';

/** The RETIRED Sprint-6 localStorage key — removed on startup (013 FR-014 supersession). */
export const TOOLBAR_STORAGE_KEY = 'audiomam-toolbar';

/**
 * Session-only toolbar customization store (Sprint 6 surface, Sprint 7 persistence model). The
 * Sprint-6 per-browser `persist` middleware is **retired** (013 FR-014 — a recorded supersession):
 * toolbar customization now persists exclusively inside workspace snapshots, following the same
 * explicit-save rules as the layout. `applyConfig` restores a captured config on workspace apply,
 * dropping ids the registries no longer know (forward compat, FR-010).
 */
interface ToolbarState extends ToolbarConfig {
  /** Add a toolbar-eligible command to `shown` (no duplicate); appends unless `atIndex` is given. */
  readonly addButton: (id: CommandId, atIndex?: number) => void;
  /** Remove a shown command (it returns to the available catalog). */
  readonly hideButton: (id: CommandId) => void;
  /** Move a shown command one position; clamped at the ends. */
  readonly reorder: (id: CommandId, dir: 'up' | 'down') => void;
  /** Replace a button's icon with another from the built-in set (FR-006). */
  readonly setIcon: (id: CommandId, icon: IconId) => void;
  /** Clear a single icon override → back to the command's default icon. */
  readonly resetIcon: (id: CommandId) => void;
  /** Restore the shipped default shown set/order and clear all overrides (FR-014). */
  readonly resetToDefault: () => void;
  /** Replace the whole config from a workspace snapshot (013); unknown ids are dropped (forward compat). */
  readonly applyConfig: (config: { shown: string[]; iconOverrides: Record<string, string> }) => void;
}

const ELIGIBLE = new Set(toolbarCatalog().map((c) => c.id));

// One-time cleanup: delete the retired per-browser preference so no dead data lingers (FR-014).
try {
  localStorage.removeItem(TOOLBAR_STORAGE_KEY);
} catch {
  /* storage unavailable — nothing to clean */
}

export const useToolbarStore = create<ToolbarState>()((set) => ({
  ...defaultToolbarConfig(),

  addButton: (id, atIndex) =>
    set((state) => {
      if (state.shown.includes(id) || !ELIGIBLE.has(id)) return state;
      const shown = state.shown.slice();
      if (atIndex === undefined || atIndex >= shown.length) shown.push(id);
      else shown.splice(Math.max(0, atIndex), 0, id);
      return { shown };
    }),

  hideButton: (id) => set((state) => ({ shown: state.shown.filter((x) => x !== id) })),

  reorder: (id, dir) =>
    set((state) => {
      const i = state.shown.indexOf(id);
      if (i < 0) return state;
      const j = dir === 'up' ? i - 1 : i + 1;
      if (j < 0 || j >= state.shown.length) return state;
      const shown = state.shown.slice();
      [shown[i], shown[j]] = [shown[j], shown[i]];
      return { shown };
    }),

  setIcon: (id, icon) => set((state) => ({ iconOverrides: { ...state.iconOverrides, [id]: icon } })),

  resetIcon: (id) =>
    set((state) => {
      const next = { ...state.iconOverrides };
      delete next[id];
      return { iconOverrides: next };
    }),

  resetToDefault: () => set(defaultToolbarConfig()),

  applyConfig: (config) =>
    set(() => ({
      shown: config.shown.filter(isCommandId),
      iconOverrides: Object.fromEntries(
        Object.entries(config.iconOverrides).filter(
          ([id, icon]) => isCommandId(id) && isIconId(icon),
        ),
      ) as ToolbarConfig['iconOverrides'],
    })),
}));
