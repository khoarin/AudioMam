/* eslint-disable react-refresh/only-export-components -- Dockview wiring module: it intentionally
   exports the panel-component map, the renderer id, and the params type alongside the renderer, so it
   is not a Fast-Refresh-eligible component file. */
import type { FunctionComponent } from 'react';
import type { IDockviewPanelProps } from 'dockview-react';
import { PanelPlaceholder } from '@components/shell/PanelPlaceholder';
import { BrowserPanel } from '@features/catalog/browser/BrowserPanel';
import { FolderTreeDockPanel } from '@features/catalog/FolderTreeDockPanel';
import { InfoDockPanel } from '@features/catalog/info/InfoDockPanel';
import { EditorPanel } from './EditorPanel';
import type { PanelId } from './types';

/** The id of the single Dockview panel renderer the host registers (varied by params). */
export const DOCK_PANEL_COMPONENT = 'panel';

/**
 * Params handed to every Dockview panel (typed, §II). Declared as a `type` (not an `interface`) so it
 * satisfies Dockview's `{ [index: string]: any }` params constraint via an implicit index signature.
 */
export type DockPanelParams = {
  readonly panelId: PanelId;
  readonly titleKey: string;
};

/**
 * The single Dockview panel renderer (FR-005). The center `editor` panel renders the reused mock
 * (`EditorPanel`, itself flag-gated, FR-015); `browser` renders the File browser (Sprint 9, spec
 * 015) and `folderTree` the tree-only dock composition with inline file leaves (spec 016 — the
 * standalone Folders page keeps the tree + contents `FolderTreePanel`); every other registered
 * panel renders the shared `PanelPlaceholder` body carrying its registry title.
 */
function DockPanelBody({ params }: IDockviewPanelProps<DockPanelParams>) {
  if (params.panelId === 'editor') return <EditorPanel />;
  if (params.panelId === 'browser') return <BrowserPanel />;
  if (params.panelId === 'folderTree') return <FolderTreeDockPanel />;
  if (params.panelId === 'info') return <InfoDockPanel />; // Sprint 11 — AM form (self-gating)
  return <PanelPlaceholder titleKey={params.titleKey} className="min-h-0 flex-1" />;
}

/**
 * Dockview component map — one renderer keyed by {@link DOCK_PANEL_COMPONENT}. The cast narrows our
 * params-typed body to Dockview's default `IDockviewPanelProps` (params: `any`) signature it expects in
 * the component record; safe because `addPanel<DockPanelParams>` supplies the matching params shape.
 */
export const DOCK_COMPONENTS: Record<string, FunctionComponent<IDockviewPanelProps>> = {
  [DOCK_PANEL_COMPONENT]: DockPanelBody as FunctionComponent<IDockviewPanelProps>,
};
