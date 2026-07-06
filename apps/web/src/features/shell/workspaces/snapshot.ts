import type { DockviewApi, SerializedDockview } from 'dockview-react';
import type { WorkspaceSnapshotEnvelope, WorkspaceToolbarSnapshot } from '@lib/apiClient';

/**
 * The single owner of the workspace snapshot envelope invariant (013):
 * `{ version, layout, toolbar }` — nothing else, never popout groups (normalized to floating at
 * capture), never the theme. Capture reads the engine (`toJSON`); apply validates, filters panels
 * unknown to the current registry, clamps floating positions into the viewport, and hands the
 * result to `fromJSON`. Any failure surfaces as {@link SnapshotApplyError} so callers can walk the
 * fallback chain (FR-010) without ever leaving a broken shell.
 */

export const SNAPSHOT_VERSION = 1;

/** Margin kept between a restored floating panel and the viewport edge (FR-011). */
const VIEWPORT_MARGIN = 16;

export class SnapshotApplyError extends Error {
  constructor(reason: string) {
    super(`Workspace snapshot could not be applied: ${reason}`);
    this.name = 'SnapshotApplyError';
  }
}

// --- Narrow structural views over SerializedDockview internals (typed locally, no `any`) ---

interface SerializedGroupData {
  views: string[];
  activeView?: string;
  id: string;
}

interface SerializedGridNode {
  type: 'branch' | 'leaf';
  data: SerializedGridNode[] | SerializedGroupData;
  size?: number;
}

interface FloatingPosition {
  left: number;
  top: number;
  width: number;
  height: number;
}

interface SerializedFloatingLike {
  data: SerializedGroupData;
  position?: Partial<FloatingPosition>;
}

interface LayoutShape {
  grid?: { root?: SerializedGridNode };
  panels?: Record<string, unknown>;
  floatingGroups?: SerializedFloatingLike[];
  popoutGroups?: SerializedFloatingLike[];
  activeGroup?: string;
}

export interface ApplyOptions {
  /** Panel ids the current registry knows — anything else is dropped before `fromJSON` (FR-010). */
  readonly knownPanelIds: readonly string[];
  /** Viewport used to clamp floating positions (defaults to the window). */
  readonly viewport?: { width: number; height: number };
  /** Applies the captured toolbar customization (sanitization is the store's concern). */
  readonly applyToolbar: (toolbar: WorkspaceToolbarSnapshot) => void;
}

/** Capture the current arrangement: engine layout (popouts → floating) + toolbar customization. */
export function captureSnapshot(
  api: DockviewApi,
  toolbar: WorkspaceToolbarSnapshot,
): WorkspaceSnapshotEnvelope {
  const layout = api.toJSON() as unknown as LayoutShape;

  // Popout browser windows are captured as floating groups (spec Clarifications): restoring real
  // windows is popup-blocker-hostile; a floating group restores 100% reliably.
  const popouts = layout.popoutGroups ?? [];
  if (popouts.length > 0) {
    layout.floatingGroups = [
      ...(layout.floatingGroups ?? []),
      ...popouts.map((group) => ({
        data: group.data,
        position: normalizePosition(group.position),
      })),
    ];
  }
  delete layout.popoutGroups;

  return {
    version: SNAPSHOT_VERSION,
    layout: layout as unknown as Record<string, unknown>,
    toolbar: { shown: [...toolbar.shown], iconOverrides: { ...toolbar.iconOverrides } },
  };
}

/** Stable deep equality (key-order independent) — drives the dirty check for the switch guard. */
export function snapshotsEqual(
  a: WorkspaceSnapshotEnvelope,
  b: WorkspaceSnapshotEnvelope,
): boolean {
  return stableStringify(a) === stableStringify(b);
}

/** Validate → filter unknown panels → clamp floats → `fromJSON` → apply toolbar. Throws {@link SnapshotApplyError}. */
export function applySnapshot(
  api: DockviewApi,
  envelope: WorkspaceSnapshotEnvelope,
  options: ApplyOptions,
): void {
  validateEnvelope(envelope);

  const layout = structuredClone(envelope.layout) as LayoutShape;
  const known = new Set(options.knownPanelIds);
  pruneUnknownPanels(layout, known);
  clampFloatingGroups(layout, options.viewport ?? windowViewport());

  try {
    api.fromJSON(layout as unknown as SerializedDockview);
  } catch (cause) {
    throw new SnapshotApplyError(
      cause instanceof Error ? cause.message : 'the engine rejected the layout',
    );
  }

  options.applyToolbar(envelope.toolbar);
}

// --- internals ---

function validateEnvelope(envelope: unknown): asserts envelope is WorkspaceSnapshotEnvelope {
  if (typeof envelope !== 'object' || envelope === null) {
    throw new SnapshotApplyError('the envelope is not an object');
  }
  const candidate = envelope as Partial<WorkspaceSnapshotEnvelope>;
  if (candidate.version !== SNAPSHOT_VERSION) {
    throw new SnapshotApplyError(`unsupported snapshot version ${String(candidate.version)}`);
  }
  if (typeof candidate.layout !== 'object' || candidate.layout === null) {
    throw new SnapshotApplyError('the layout is missing or not an object');
  }
  const toolbar = candidate.toolbar as Partial<WorkspaceToolbarSnapshot> | undefined;
  if (
    toolbar === undefined ||
    !Array.isArray(toolbar.shown) ||
    typeof toolbar.iconOverrides !== 'object' ||
    toolbar.iconOverrides === null
  ) {
    throw new SnapshotApplyError('the toolbar section is missing or malformed');
  }
}

/** Drop panels the current registry no longer knows from panels, the grid tree, and floats (FR-010). */
function pruneUnknownPanels(layout: LayoutShape, known: ReadonlySet<string>): void {
  if (layout.panels) {
    for (const id of Object.keys(layout.panels)) {
      if (!known.has(id)) delete layout.panels[id];
    }
  }
  if (layout.grid?.root) {
    layout.grid.root = pruneGridNode(layout.grid.root, known) ?? {
      type: 'branch',
      data: [],
    };
  }
  if (layout.floatingGroups) {
    layout.floatingGroups = layout.floatingGroups
      .map((group) => pruneGroupData(group, known))
      .filter((group): group is SerializedFloatingLike => group !== null);
  }
}

function pruneGridNode(node: SerializedGridNode, known: ReadonlySet<string>): SerializedGridNode | null {
  if (node.type === 'leaf') {
    const data = node.data as SerializedGroupData;
    const views = data.views.filter((view) => known.has(view));
    if (views.length === 0) return null;
    const activeView = data.activeView && views.includes(data.activeView) ? data.activeView : views[0];
    return { ...node, data: { ...data, views, activeView } };
  }
  const children = (node.data as SerializedGridNode[])
    .map((child) => pruneGridNode(child, known))
    .filter((child): child is SerializedGridNode => child !== null);
  if (children.length === 0) return null;
  return { ...node, data: children };
}

function pruneGroupData(
  group: SerializedFloatingLike,
  known: ReadonlySet<string>,
): SerializedFloatingLike | null {
  const views = group.data.views.filter((view) => known.has(view));
  if (views.length === 0) return null;
  const activeView =
    group.data.activeView && views.includes(group.data.activeView) ? group.data.activeView : views[0];
  return { ...group, data: { ...group.data, views, activeView } };
}

/** Bring every floating group back within the visible viewport (FR-011). */
function clampFloatingGroups(layout: LayoutShape, viewport: { width: number; height: number }): void {
  if (!layout.floatingGroups) return;
  layout.floatingGroups = layout.floatingGroups.map((group) => {
    const position = normalizePosition(group.position);
    const width = Math.min(position.width, Math.max(viewport.width - VIEWPORT_MARGIN * 2, 120));
    const height = Math.min(position.height, Math.max(viewport.height - VIEWPORT_MARGIN * 2, 80));
    const left = clamp(position.left, 0, Math.max(viewport.width - width, 0));
    const top = clamp(position.top, 0, Math.max(viewport.height - height, 0));
    return { ...group, position: { left, top, width, height } };
  });
}

function normalizePosition(position?: Partial<FloatingPosition>): FloatingPosition {
  return {
    left: position?.left ?? 80,
    top: position?.top ?? 80,
    width: position?.width ?? 480,
    height: position?.height ?? 320,
  };
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

function windowViewport(): { width: number; height: number } {
  return { width: window.innerWidth, height: window.innerHeight };
}

function stableStringify(value: unknown): string {
  return JSON.stringify(sortKeysDeep(value));
}

function sortKeysDeep(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortKeysDeep);
  if (typeof value === 'object' && value !== null) {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([key, entry]) => [key, sortKeysDeep(entry)]),
    );
  }
  return value;
}
