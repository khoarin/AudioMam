/**
 * Pure segment-selection logic for the editor (Sprint 17, feature 025).
 *
 * Segment selection is transient VIEW state (never persisted, never on the undo stack — FR-009/012),
 * so this module works on plain `SegmentRef`s and never touches the EDL geometry. It owns the set
 * algebra (single / multi / select-all) and the lasso hit-testing (US3). No React, no store —
 * unit-tested in isolation (research §3).
 */

import { type Edl, type SegmentRef, segmentLength } from './edlModel';

export type { SegmentRef } from './edlModel';

export const sameRef = (a: SegmentRef, b: SegmentRef): boolean =>
  a.trackIndex === b.trackIndex && a.segmentId === b.segmentId;

export const isSelected = (selected: readonly SegmentRef[], ref: SegmentRef): boolean =>
  selected.some((s) => sameRef(s, ref));

/** Replace the whole selection with a single segment (a plain click). */
export const selectOnly = (ref: SegmentRef): SegmentRef[] => [ref];

/** Add the ref if absent, remove it if present (modifier-click). */
export function toggleRef(selected: readonly SegmentRef[], ref: SegmentRef): SegmentRef[] {
  return isSelected(selected, ref) ? selected.filter((s) => !sameRef(s, ref)) : [...selected, ref];
}

/** Every segment across every lane (select-all). */
export function selectAll(edl: Edl): SegmentRef[] {
  return edl.tracks.flatMap((t) => t.segments.map((s) => ({ trackIndex: t.index, segmentId: s.id })));
}

/** A lasso rectangle in timeline pixel space (x = time, y = lanes). */
export interface LassoRect {
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
}

/** Per-lane vertical geometry in the same pixel space as the lasso (top/bottom of each lane). */
export interface LaneGeometry {
  readonly trackIndex: number;
  readonly top: number;
  readonly bottom: number;
}

const overlaps1d = (aLo: number, aHi: number, bLo: number, bHi: number): boolean => aLo < bHi && bLo < aHi;

/**
 * Segments whose pixel rectangle intersects the lasso, across every lane the rectangle spans (FR-011).
 * A segment's horizontal extent is `positionFrames…+length` scaled by `pxPerSecond`; its vertical
 * extent is its lane's [top,bottom]. Returns refs for exactly the intersected segments.
 */
export function segmentsInLasso(
  edl: Edl,
  rect: LassoRect,
  pxPerSecond: number,
  lanes: readonly LaneGeometry[],
): SegmentRef[] {
  const xLo = Math.min(rect.x0, rect.x1);
  const xHi = Math.max(rect.x0, rect.x1);
  const yLo = Math.min(rect.y0, rect.y1);
  const yHi = Math.max(rect.y0, rect.y1);
  const pxPerFrame = pxPerSecond / edl.timeline.sampleRate;
  const hits: SegmentRef[] = [];
  for (const lane of lanes) {
    if (!overlaps1d(yLo, yHi, lane.top, lane.bottom)) continue;
    const track = edl.tracks.find((t) => t.index === lane.trackIndex);
    if (!track) continue;
    for (const seg of track.segments) {
      const segLo = seg.positionFrames * pxPerFrame;
      const segHi = (seg.positionFrames + segmentLength(seg)) * pxPerFrame;
      if (overlaps1d(xLo, xHi, segLo, segHi)) hits.push({ trackIndex: lane.trackIndex, segmentId: seg.id });
    }
  }
  return hits;
}
