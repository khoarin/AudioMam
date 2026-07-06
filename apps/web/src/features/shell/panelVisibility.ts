import type { AddPanelPositionOptions, DockviewApi, IDockviewPanel } from 'dockview-react';
import { PANEL_REGISTRY, panelsInRegion } from './panelRegistry';
import { DOCK_PANEL_COMPONENT, type DockPanelParams } from './dockPanels';
import type { PanelDefinition, PanelId, RegionId } from './types';

/**
 * Dock-side panel visibility (013 C1 inversion): the engine owns which panels are open. Menu
 * toggles call these helpers — native `addPanel`/`removePanel` — and the `panelLayoutStore`
 * mirror follows via the dock's `onDidAddPanel`/`onDidRemovePanel` events. Nothing outside the
 * engine writes visibility.
 */

/** Direction a non-centre region docks relative to the centre editor (seeds default placement). */
export const REGION_DIRECTION: Record<Exclude<RegionId, 'center'>, 'left' | 'right' | 'below'> = {
  left: 'left',
  right: 'right',
  bottom: 'below',
};

export type TranslateFn = (key: string) => string;

/** Add a single registry panel to the dock as a native Dockview panel. */
export function addRegistryPanel(
  api: DockviewApi,
  translate: TranslateFn,
  panel: PanelDefinition,
  position?: AddPanelPositionOptions,
): IDockviewPanel {
  return api.addPanel<DockPanelParams>({
    id: panel.id,
    component: DOCK_PANEL_COMPONENT,
    title: translate(panel.titleKey),
    params: { panelId: panel.id, titleKey: panel.titleKey },
    ...(position ? { position } : {}),
  });
}

/** Where a re-added panel docks: into an existing region group, else beside the editor. */
export function placementFor(
  api: DockviewApi,
  panel: PanelDefinition,
): AddPanelPositionOptions | undefined {
  const sibling = panelsInRegion(panel.region)
    .filter((candidate) => candidate.id !== panel.id)
    .map((candidate) => api.getPanel(candidate.id))
    .find((candidate): candidate is IDockviewPanel => !!candidate);
  if (sibling) return { referenceGroup: sibling.group, direction: 'within' };
  const editor = api.getPanel('editor');
  if (editor && panel.region !== 'center') {
    return { referencePanel: 'editor', direction: REGION_DIRECTION[panel.region] };
  }
  return undefined;
}

/** Show a hidden panel at its default placement — a no-op when it is already open. */
export function showPanel(api: DockviewApi, translate: TranslateFn, panelId: PanelId): void {
  if (api.getPanel(panelId)) return;
  const definition = PANEL_REGISTRY.find((panel) => panel.id === panelId);
  if (definition) addRegistryPanel(api, translate, definition, placementFor(api, definition));
}

/** Hide (close) an open panel natively — a no-op when it is already closed. */
export function hidePanel(api: DockviewApi, panelId: PanelId): void {
  const panel = api.getPanel(panelId);
  if (panel) api.removePanel(panel);
}

/** The View-menu toggle: show/hide via the dock API (the mirror follows the engine's events). */
export function setPanelVisible(
  api: DockviewApi,
  translate: TranslateFn,
  panelId: PanelId,
  visible: boolean,
): void {
  if (visible) showPanel(api, translate, panelId);
  else hidePanel(api, panelId);
}
