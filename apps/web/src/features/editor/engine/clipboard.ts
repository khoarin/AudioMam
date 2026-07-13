/**
 * Pure clipboard normalization for the editor (Sprint 18, feature 026).
 *
 * The editor clipboard is transient runtime VIEW state (never persisted, never on the undo stack —
 * FR-005), so this module only turns a segment selection into a normalized {@link ClipboardPayload}
 * that {@link pasteSegments} later places. No React, no store — unit-tested in isolation (research §4).
 */

import { type ClipboardPayload, type Edl, type Segment, type SegmentRef } from './edlModel';

export type { ClipboardItem, ClipboardPayload } from './edlModel';

/**
 * Build a normalized clipboard payload from the current selection (copy / cut). Each item records its
 * source region, its **original track index**, and its start **relative to the earliest** copied
 * segment (so paste can anchor the group at the playhead). Carries `name`/`color`; `locked` is not
 * carried (pasted copies are unlocked). Returns `null` when nothing resolvable is selected.
 */
export function toClipboard(edl: Edl, refs: readonly SegmentRef[]): ClipboardPayload | null {
  const found: { trackIndex: number; seg: Segment }[] = [];
  for (const r of refs) {
    const seg = edl.tracks.find((t) => t.index === r.trackIndex)?.segments.find((s) => s.id === r.segmentId);
    if (seg) found.push({ trackIndex: r.trackIndex, seg });
  }
  if (found.length === 0) return null;
  const earliest = Math.min(...found.map((f) => f.seg.positionFrames));
  return {
    items: found.map((f) => ({
      trackIndex: f.trackIndex,
      relativePositionFrames: f.seg.positionFrames - earliest,
      sourceFileId: f.seg.sourceFileId,
      sourceInFrames: f.seg.sourceInFrames,
      sourceOutFrames: f.seg.sourceOutFrames,
      ...(f.seg.polarityInverted !== undefined ? { polarityInverted: f.seg.polarityInverted } : {}),
      ...(f.seg.name !== undefined ? { name: f.seg.name } : {}),
      ...(f.seg.color !== undefined ? { color: f.seg.color } : {}),
      // v6 processing (Sprint 21): gain/pan/fades/stretch travel with the copy, like name/color.
      ...(f.seg.gainDb !== undefined ? { gainDb: f.seg.gainDb } : {}),
      ...(f.seg.pan !== undefined ? { pan: f.seg.pan } : {}),
      ...(f.seg.fadeInFrames !== undefined ? { fadeInFrames: f.seg.fadeInFrames } : {}),
      ...(f.seg.fadeOutFrames !== undefined ? { fadeOutFrames: f.seg.fadeOutFrames } : {}),
      ...(f.seg.stretch !== undefined ? { stretch: f.seg.stretch } : {}),
    })),
  };
}
