import { create } from 'zustand';
import type { Edl } from './engine/edlModel';
import {
  type LaneGeometry,
  type LassoRect,
  type SegmentRef,
  isSelected as isSelectedIn,
  segmentsInLasso,
  selectAll as selectAllIn,
  selectOnly as selectOnlyIn,
  toggleRef,
} from './engine/selection';

/**
 * Runtime segment-selection + lasso state for the editor (Sprint 17, feature 025).
 *
 * Deliberately SEPARATE from `editorStore` (edit + undo history) and `transportStore` (transport /
 * play-around time-range): the segment selection and the in-progress lasso are VIEW state that is
 * NEVER persisted and NEVER on the undo stack (FR-009/FR-012). Reset on New edit / load.
 */
interface SelectionState {
  /** Currently selected segments across lanes (FR-005/FR-006). */
  selected: SegmentRef[];
  /** In-progress lasso rectangle (timeline px), or null when not lassoing (FR-011). */
  lasso: LassoRect | null;

  isSelected: (ref: SegmentRef) => boolean;
  /** Replace the selection with a single segment (plain click). */
  selectOnly: (ref: SegmentRef) => void;
  /** Add/remove a segment (modifier-click). */
  toggle: (ref: SegmentRef) => void;
  /** Select every segment across every lane. */
  selectAll: (edl: Edl) => void;
  /** Clear the selection (empty-timeline click / clear shortcut). */
  clear: () => void;
  setLasso: (rect: LassoRect | null) => void;
  /** Finish a lasso: select exactly the intersected segments across spanned lanes, then clear the rect. */
  commitLasso: (edl: Edl, pxPerSecond: number, lanes: readonly LaneGeometry[]) => void;
  /** Drop selection refs to segments that no longer exist after an edit mutation. */
  prune: (edl: Edl) => void;
  reset: () => void;
}

const stillExists = (edl: Edl, ref: SegmentRef): boolean =>
  edl.tracks.some((t) => t.index === ref.trackIndex && t.segments.some((s) => s.id === ref.segmentId));

export const useSelectionStore = create<SelectionState>((set, get) => ({
  selected: [],
  lasso: null,

  isSelected: (ref) => isSelectedIn(get().selected, ref),
  selectOnly: (ref) => set({ selected: selectOnlyIn(ref) }),
  toggle: (ref) => set((state) => ({ selected: toggleRef(state.selected, ref) })),
  selectAll: (edl) => set({ selected: selectAllIn(edl) }),
  clear: () => set({ selected: [] }),
  setLasso: (lasso) => set({ lasso }),
  commitLasso: (edl, pxPerSecond, lanes) =>
    set((state) => ({ selected: segmentsInLasso(edl, state.lasso ?? { x0: 0, y0: 0, x1: 0, y1: 0 }, pxPerSecond, lanes), lasso: null })),
  prune: (edl) => set((state) => ({ selected: state.selected.filter((ref) => stillExists(edl, ref)) })),
  reset: () => set({ selected: [], lasso: null }),
}));
