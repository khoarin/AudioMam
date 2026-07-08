import { REGION_IDS } from './types';
import type { PanelDefinition, PanelId, RegionId, StatusBarSlot } from './types';

/**
 * The single source of the panel set: every product panel, its default region (used only to seed the
 * dock's default arrangement), and any flag gating its content. Order within a region follows the
 * mockup (`docs/mockup/edit-page.html`). Adding a future feature means filling its panel — not changing
 * the dock mechanics. Every panel is hideable (no pinning — FR-013).
 */
export const PANEL_REGISTRY: readonly PanelDefinition[] = [
  // Left navigation rail
  { id: 'folderTree', titleKey: 'shell.panel.folderTree', region: 'left', hideable: true },
  // Sprint 13 (feature 021): search is no longer a dock panel — it is a search box in the folder
  // panel that opens a modal popup (docs/mockup/edit-page.html). The old 'search' placeholder is gone.
  { id: 'clipbin', titleKey: 'shell.panel.clipbin', region: 'left', hideable: true },
  // Center group: the File browser (Sprint 9, spec 015 US1) tabbed before the editor (content gated
  // by the existing Editor flag). Both are normal native panels — closable, no pin.
  { id: 'browser', titleKey: 'shell.panel.browser', region: 'center', hideable: true },
  { id: 'editor', titleKey: 'shell.panel.editor', region: 'center', flag: 'Editor', hideable: true },
  // Right inspector tab strip
  { id: 'effects', titleKey: 'shell.panel.effects', region: 'right', group: 'inspector', hideable: true },
  { id: 'info', titleKey: 'shell.panel.info', region: 'right', group: 'inspector', hideable: true },
  { id: 'segment', titleKey: 'shell.panel.segment', region: 'right', group: 'inspector', hideable: true },
  // Bottom mixer band
  { id: 'mixer', titleKey: 'shell.panel.mixer', region: 'bottom', hideable: true },
] as const;

/** Panels assigned to a region, in registry order. Seeds the default arrangement and re-add placement. */
export function panelsInRegion(region: RegionId): readonly PanelDefinition[] {
  return PANEL_REGISTRY.filter((panel) => panel.region === region);
}

/** Panels the user may show/hide from the View menu — now every panel (FR-013/FR-009). */
export function hideablePanels(): readonly PanelDefinition[] {
  return PANEL_REGISTRY.filter((panel) => panel.hideable);
}

/**
 * The default grouping: one tab group per region, panels in registry order, the first the default
 * active tab. This is the arrangement the dock builds on load and resets to. Every region key is
 * present (possibly with an empty list) so callers can iterate deterministically.
 */
export function defaultGroupsByRegion(): Record<RegionId, PanelId[]> {
  const groups = Object.fromEntries(REGION_IDS.map((region) => [region, [] as PanelId[]])) as Record<
    RegionId,
    PanelId[]
  >;
  for (const panel of PANEL_REGISTRY) groups[panel.region].push(panel.id);
  return groups;
}

/** Static status-bar slots mirroring the mockup. Values are sample/static this sprint. */
export const STATUS_BAR_SLOTS: readonly StatusBarSlot[] = [
  { id: 'save', labelKey: 'shell.status.save.label', valueKey: 'shell.status.save.value' },
  {
    id: 'selection',
    labelKey: 'shell.status.selection.label',
    valueKey: 'shell.status.selection.value',
  },
  { id: 'dock', labelKey: 'shell.status.dock.label', valueKey: 'shell.status.dock.value' },
  { id: 'format', labelKey: 'shell.status.format.label', valueKey: 'shell.status.format.value' },
] as const;
