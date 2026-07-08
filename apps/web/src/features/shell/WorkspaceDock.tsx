import { useCallback, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { DockviewReact, type DockviewApi, type DockviewReadyEvent } from 'dockview-react';

/** A disposable engine subscription (dockview's IDisposable is not re-exported by dockview-react). */
type Disposable = { dispose: () => void };
import { useEffectiveTheme } from '@features/theme/useEffectiveTheme';
import { panelsInRegion } from './panelRegistry';
import { usePanelLayoutStore } from './panelLayoutStore';
import { useDockApiStore } from './dockApi';
import { addRegistryPanel, REGION_DIRECTION, type TranslateFn } from './panelVisibility';
import { DOCK_COMPONENTS } from './dockPanels';
import { DockPanelActions } from './DockPanelActions';
import { decorateFloatingGroups } from './floatingA11y';
import type { PanelId } from './types';

/**
 * Build the dock's **default arrangement** from the registry using only native `addPanel` calls — no
 * geometry constraints, no group locking, no drag-veto guards. One tab group per region, every panel
 * present (all visible), in registry order with the first active: editor (centre) is the anchor;
 * left/right dock beside it; bottom spans below. This is what a fresh load and reset-to-default
 * produce; workspace snapshots are applied on top of it (013).
 */
function buildLayout(api: DockviewApi, translate: TranslateFn): void {
  api.clear();

  let referenceId: string | null = null;
  const center = panelsInRegion('center');
  if (center.length > 0) {
    const anchor = addRegistryPanel(api, translate, center[0]);
    referenceId = center[0].id;
    for (let index = 1; index < center.length; index++) {
      addRegistryPanel(api, translate, center[index], {
        referenceGroup: anchor.group,
        direction: 'within',
      });
    }
    anchor.api.setActive();
  }

  for (const region of ['left', 'right'] as const) {
    const panels = panelsInRegion(region);
    if (panels.length === 0) continue;
    const anchor = addRegistryPanel(
      api,
      translate,
      panels[0],
      referenceId ? { referencePanel: referenceId, direction: REGION_DIRECTION[region] } : undefined,
    );
    referenceId ??= anchor.id;
    for (let index = 1; index < panels.length; index++) {
      addRegistryPanel(api, translate, panels[index], {
        referenceGroup: anchor.group,
        direction: 'within',
      });
    }
    anchor.api.setActive();
  }

  const bottom = panelsInRegion('bottom');
  if (bottom.length > 0) {
    const anchor = addRegistryPanel(
      api,
      translate,
      bottom[0],
      referenceId ? { direction: 'below' } : undefined,
    );
    for (let index = 1; index < bottom.length; index++) {
      addRegistryPanel(api, translate, bottom[index], {
        referenceGroup: anchor.group,
        direction: 'within',
      });
    }
    anchor.api.setActive();
  }
}

/** Refresh the visibility mirror from the engine's current panel set (013 C1 — dock owns visibility). */
function syncVisibilityMirror(api: DockviewApi): void {
  usePanelLayoutStore
    .getState()
    .syncFromDock(api.panels.map((panel) => panel.id as PanelId));
}

/**
 * The Dockview-hosted main dock area. The dock is **native Dockview**: panels/groups, built-in
 * drag-and-drop docking/splitting/tab-reorder, native default tabs and header controls, and native
 * floating groups. The only customization is the keyboard/ARIA layer ({@link DockPanelActions}) and the
 * floating-window role/name decoration — the §VI-mandated, §I-sanctioned exception. The host publishes
 * the live API into {@link useDockApiStore} (menus + workspace snapshots drive the engine through it)
 * and keeps the `panelLayoutStore` visibility **mirror** in sync via `onDidAddPanel`/`onDidRemovePanel`
 * — the engine is the single source of truth for which panels are open (013 C1). The host carries the
 * **base Dockview theme class matching the app's light/dark mode** plus the `dockview-theme-audiomam`
 * override (which remaps the consumed `--dv-*` colours to semantic tokens). App chrome (app bar,
 * toolbar, status bar, side nav) stays bespoke and OUTSIDE the engine.
 */
export function WorkspaceDock() {
  const { t } = useTranslation();
  // Base theme class follows the effective light/dark theme so non-overridden --dv-* vars match too.
  const baseThemeClass =
    useEffectiveTheme() === 'dark' ? 'dockview-theme-dark' : 'dockview-theme-light';
  const apiRef = useRef<DockviewApi | null>(null);
  const dockRootRef = useRef<HTMLDivElement | null>(null);
  const subsRef = useRef<Disposable[]>([]);
  const translate = useCallback((key: string) => t(key), [t]);
  const setApi = useDockApiStore((state) => state.setApi);
  // Tag Dockview's floating-group DOM with a window role + accessible name on every layout change.
  const decorateFloats = useCallback(
    () => decorateFloatingGroups(dockRootRef.current, (panel) => t('shell.float.window', { panel })),
    [t],
  );

  const handleReady = useCallback(
    (event: DockviewReadyEvent) => {
      apiRef.current = event.api;
      buildLayout(event.api, translate);
      subsRef.current.push(
        event.api.onDidLayoutChange(() => decorateFloats()),
        // The mirror follows the engine — every add/remove, whatever its origin (menu toggle,
        // native tab close, snapshot apply), lands in the store (013 C1).
        event.api.onDidAddPanel(() => syncVisibilityMirror(event.api)),
        event.api.onDidRemovePanel(() => syncVisibilityMirror(event.api)),
      );
      syncVisibilityMirror(event.api);
      setApi(event.api);
    },
    [translate, decorateFloats, setApi],
  );

  // A reset signal rebuilds the default arrangement (the mirror re-derives from panel events).
  // Cleanup on unmount disposes engine subscriptions and clears the published API handle (§IV).
  useEffect(() => {
    const unsubscribe = usePanelLayoutStore.subscribe((state, previous) => {
      const api = apiRef.current;
      if (!api) return;
      if (state.resetNonce !== previous.resetNonce) {
        buildLayout(api, translate);
        syncVisibilityMirror(api);
        decorateFloats();
      }
    });
    return () => {
      unsubscribe();
      subsRef.current.forEach((subscription) => subscription.dispose());
      subsRef.current = [];
      setApi(null);
    };
  }, [translate, decorateFloats, setApi]);

  return (
    <div
      ref={dockRootRef}
      data-slot="workspace-dock"
      className={`${baseThemeClass} dockview-theme-audiomam relative min-h-0 w-full flex-1`}
    >
      <DockviewReact
        components={DOCK_COMPONENTS}
        rightHeaderActionsComponent={DockPanelActions}
        onReady={handleReady}
      />
    </div>
  );
}
