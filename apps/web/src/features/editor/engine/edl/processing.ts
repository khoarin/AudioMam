import {
  clampDb,
  clampPan,
  clampSegmentDb,
  clampStretch,
  DEFAULT_FADE_CURVE,
  DEFAULT_TRACK_ID,
  InvalidEdlError,
  overlaps,
  SEGMENT_GAIN_MAX_DB,
  SEGMENT_GAIN_MIN_DB,
  segmentLength,
  trackAt,
  withTrack,
} from './core';
import type { Edl, FadeCurve, Segment, SegmentColor, Track } from './core';
import { type SegmentRef, clampedFades, emptyTrack, findSegment, mapRefs, refKey, splitSegment } from './editing';
import { crossfadeOverlapFrames } from './serialization';
/** Set a palette color on a batch of segments (Sprint 18, FR-016); skips locked members. */
export function setSegmentColor(edl: Edl, refs: readonly SegmentRef[], color: SegmentColor): Edl {
  return mapRefs(edl, refs, true, (s) => ({ ...s, color }));
}

/** Lock or unlock a batch of segments (Sprint 18, FR-012); lock/unlock itself is never guarded. */
export function setSegmentLocked(edl: Edl, refs: readonly SegmentRef[], locked: boolean): Edl {
  return mapRefs(edl, refs, false, (s) => ({ ...s, locked }));
}

/**
 * Set the level (gain) of a batch of segments to an absolute dB value (Sprint 21, US1/US4; FR-001).
 * Clamped to the SEGMENT range (−60…+24 via `clampSegmentDb`); locked members are skipped. The same
 * attribute backs the per-segment volume control and normalize's result (one source of truth).
 */
export function setSegmentGain(edl: Edl, refs: readonly SegmentRef[], db: number): Edl {
  const next = clampSegmentDb(db);
  return mapRefs(edl, refs, true, (s) => ({ ...s, gainDb: next }));
}

/** Nudge each segment's level by a relative dB delta, clamped per segment (US1); locked skipped. */
export function adjustSegmentGain(edl: Edl, refs: readonly SegmentRef[], deltaDb: number): Edl {
  return mapRefs(edl, refs, true, (s) => ({ ...s, gainDb: clampSegmentDb((s.gainDb ?? 0) + deltaDb) }));
}

/** Set the stereo pan of a batch of segments, clamped to −1…+1 (Sprint 21, US4; FR-009); locked skipped. */
export function setSegmentPan(edl: Edl, refs: readonly SegmentRef[], pan: number): Edl {
  const next = clampPan(pan);
  return mapRefs(edl, refs, true, (s) => ({ ...s, pan: next }));
}

/**
 * Set a segment's fade-in and/or fade-out length in timeline frames (Sprint 21, US2; FR-004/FR-005).
 * An `undefined` argument leaves that fade unchanged. Each fade clamps to the segment's TIMELINE
 * length and the pair is mutually clamped (they meet at most at one point, fade-in priority).
 * Locked ⇒ no-op. Returns a new `Edl`.
 */
export function setSegmentFade(
  edl: Edl,
  trackIndex: number,
  segmentId: string,
  fadeInFrames?: number,
  fadeOutFrames?: number,
): Edl {
  const track = trackAt(edl, trackIndex);
  const seg = track.segments.find((s) => s.id === segmentId);
  if (!seg || seg.locked === true) return edl;
  const fades = clampedFades(
    fadeInFrames ?? seg.fadeInFrames,
    fadeOutFrames ?? seg.fadeOutFrames,
    segmentLength(seg),
  );
  if (fades.fadeInFrames === seg.fadeInFrames && fades.fadeOutFrames === seg.fadeOutFrames) return edl;
  return withTrack(
    edl,
    trackIndex,
    track.segments.map((s) => (s.id === segmentId ? { ...s, ...fades } : s)),
  );
}

/**
 * Track-level fade (Sprint 21, US2 clarification): a track fade-in sets a fade-in on the track's
 * EARLIEST segment and a track fade-out sets a fade-out on its LATEST — reusing the per-segment fade
 * attribute (no separate track-wide fade region this sprint). Locked endpoints refuse per the
 * segment rule. Returns a new `Edl`.
 */
export function setTrackFade(
  edl: Edl,
  trackIndex: number,
  fadeInFrames?: number,
  fadeOutFrames?: number,
): Edl {
  const track = trackAt(edl, trackIndex);
  if (track.segments.length === 0) return edl;
  const sorted = [...track.segments].sort((a, b) => a.positionFrames - b.positionFrames);
  const earliest = sorted[0];
  const latest = sorted.reduce((best, s) =>
    s.positionFrames + segmentLength(s) > best.positionFrames + segmentLength(best) ? s : best,
  );
  let next = edl;
  if (fadeInFrames !== undefined) next = setSegmentFade(next, trackIndex, earliest.id, fadeInFrames, undefined);
  if (fadeOutFrames !== undefined) next = setSegmentFade(next, trackIndex, latest.id, undefined, fadeOutFrames);
  return next;
}

/**
 * Set the curve shape of a batch of segments' plain fade-in or fade-out (Sprint 22 US1, FR-003).
 * `linear` is the default and stores as ABSENT (an unfaded/linear segment round-trips without the
 * key). Locked members are skipped. Returns the original `edl` when nothing changed.
 */
export function setFadeCurve(
  edl: Edl,
  refs: readonly SegmentRef[],
  which: 'in' | 'out',
  curve: FadeCurve,
): Edl {
  const value = curve === DEFAULT_FADE_CURVE ? undefined : curve;
  return mapRefs(edl, refs, true, (s) =>
    which === 'in' ? { ...s, fadeInCurve: value } : { ...s, fadeOutCurve: value },
  );
}

/** The incoming segment + its predecessor on a track (by position order), or null. */
function crossfadePairOf(
  track: Track,
  segmentId: string,
): { prev: Segment; seg: Segment; follower: Segment | undefined } | null {
  const sorted = [...track.segments].sort((a, b) => a.positionFrames - b.positionFrames);
  const i = sorted.findIndex((s) => s.id === segmentId);
  if (i <= 0) return null;
  return { prev: sorted[i - 1], seg: sorted[i], follower: sorted[i + 1] };
}

/** The largest legal crossfade duration for a pair (shorter segment, minus prev's own head region). */
function maxCrossfadeFrames(track: Track, prev: Segment, seg: Segment): number {
  const prevHead = prev.crossfadeCurve !== undefined ? crossfadeOverlapFrames(track, prev.id) : 0;
  return Math.min(segmentLength(seg), segmentLength(prev) - prevHead);
}

/**
 * Would placing `seg` at `positionFrames` (with `headOverlap` frames of its own head crossfade
 * remaining) keep the invariant against its FOLLOWER? A curve-less follower forbids any overlap; a
 * crossfaded follower allows it within the shorter-segment and chain rules.
 */
function fitsBeforeFollower(
  seg: Segment,
  positionFrames: number,
  follower: Segment | undefined,
  headOverlap: number,
): boolean {
  if (!follower) return true;
  const overlapOut = positionFrames + segmentLength(seg) - follower.positionFrames;
  if (overlapOut <= 0) return true;
  if (follower.crossfadeCurve === undefined) return false; // would create a curve-less overlap
  return (
    headOverlap + overlapOut <= segmentLength(seg) &&
    overlapOut <= Math.min(segmentLength(seg), segmentLength(follower))
  );
}

/**
 * Create a crossfade between a segment and its PREDECESSOR (Sprint 22 US1, FR-001/FR-002).
 * Already overlapping ⇒ set the curve (duration = the existing overlap). Merely abutting (or gapped)
 * ⇒ AUTO-CREATE the overlap by pulling the incoming segment earlier by `frames` (clarification Q4),
 * clamped to the shorter segment and to the room left by the predecessor's own head crossfade; no
 * room ⇒ refused (returns `edl` unchanged). Clears the fades at the join (the crossfade IS the fade
 * there). Locked on either side ⇒ refused. One value in, one out (a single undo step at the store).
 */
export function createCrossfade(
  edl: Edl,
  trackIndex: number,
  segmentId: string,
  frames: number,
  curve: FadeCurve,
): Edl {
  const track = trackAt(edl, trackIndex);
  const pair = crossfadePairOf(track, segmentId);
  if (!pair) return edl;
  const { prev, seg } = pair;
  if (prev.locked === true || seg.locked === true) return edl;

  const existingOverlap = prev.positionFrames + segmentLength(prev) - seg.positionFrames;
  let position = seg.positionFrames;
  if (existingOverlap <= 0) {
    const want = Math.round(frames);
    if (want <= 0) return edl;
    const duration = Math.min(want, maxCrossfadeFrames(track, prev, seg));
    if (duration <= 0) return edl;
    position = prev.positionFrames + segmentLength(prev) - duration;
  }
  return withTrack(
    edl,
    trackIndex,
    track.segments.map((s) => {
      if (s.id === seg.id) {
        // The crossfade replaces the incoming fade-in at the join (exclusivity, FR-002).
        return { ...s, positionFrames: position, crossfadeCurve: curve, fadeInFrames: undefined };
      }
      if (s.id === prev.id) return { ...s, fadeOutFrames: undefined };
      return s;
    }),
  );
}

/**
 * Resize an existing crossfade by MOVING the incoming segment (duration = geometry; Sprint 22 US1).
 * Clamps like {@link createCrossfade}; `frames` ≤ 0 delegates to {@link removeCrossfade}; refused
 * (unchanged) when there is no crossfade, a side is locked, or the move would collide with the
 * following segment.
 */
export function setCrossfadeDuration(edl: Edl, trackIndex: number, segmentId: string, frames: number): Edl {
  const track = trackAt(edl, trackIndex);
  const pair = crossfadePairOf(track, segmentId);
  if (!pair) return edl;
  const { prev, seg, follower } = pair;
  if (prev.locked === true || seg.locked === true) return edl;
  const existingOverlap = prev.positionFrames + segmentLength(prev) - seg.positionFrames;
  if (seg.crossfadeCurve === undefined && existingOverlap <= 0) return edl; // nothing to size
  const want = Math.round(frames);
  if (want <= 0) return removeCrossfade(edl, trackIndex, segmentId);
  const duration = Math.min(want, maxCrossfadeFrames(track, prev, seg));
  if (duration <= 0) return edl;
  const position = prev.positionFrames + segmentLength(prev) - duration;
  if (position === seg.positionFrames) return edl; // unchanged
  if (position > seg.positionFrames && !fitsBeforeFollower(seg, position, follower, duration)) return edl;
  return withTrack(
    edl,
    trackIndex,
    track.segments.map((s) => (s.id === seg.id ? { ...s, positionFrames: position } : s)),
  );
}

/** Swap the curve of an existing crossfade (no geometry change). No crossfade / locked ⇒ no-op. */
export function setCrossfadeCurve(edl: Edl, trackIndex: number, segmentId: string, curve: FadeCurve): Edl {
  const track = trackAt(edl, trackIndex);
  const seg = track.segments.find((s) => s.id === segmentId);
  if (!seg || seg.locked === true || seg.crossfadeCurve === undefined) return edl;
  if (seg.crossfadeCurve === curve) return edl;
  return withTrack(
    edl,
    trackIndex,
    track.segments.map((s) => (s.id === segmentId ? { ...s, crossfadeCurve: curve } : s)),
  );
}

/**
 * Remove a crossfade: clear the curve and push the incoming segment right to ABUT its predecessor.
 * Refused (unchanged) when pushing right would collide with the following segment (the user makes
 * room first — consistent with the stretch rule), or a side is locked.
 */
export function removeCrossfade(edl: Edl, trackIndex: number, segmentId: string): Edl {
  const track = trackAt(edl, trackIndex);
  const pair = crossfadePairOf(track, segmentId);
  if (!pair) return edl;
  const { prev, seg, follower } = pair;
  if (prev.locked === true || seg.locked === true) return edl;
  if (seg.crossfadeCurve === undefined) return edl;
  const position = prev.positionFrames + segmentLength(prev);
  if (position !== seg.positionFrames && !fitsBeforeFollower(seg, position, follower, 0)) return edl;
  return withTrack(
    edl,
    trackIndex,
    track.segments.map((s) =>
      s.id === segmentId ? { ...s, positionFrames: position, crossfadeCurve: undefined } : s,
    ),
  );
}

/**
 * Time-stretch a segment to a new ratio (Sprint 21, US5; FR-011/FR-012): the timeline length becomes
 * `round(sourceWindow × ratio)` with pitch preserved by playback and the source window unchanged.
 * The ratio clamps to 0.5…2; a stretch whose new length would OVERLAP another segment on the track
 * is REFUSED (returns `edl` unchanged — no clamp-to-gap, no ripple); locked ⇒ no-op. Fades re-clamp
 * to the new length. A ratio of exactly 1 stores as absent (no stretch). Returns a new `Edl`.
 */
export function setSegmentStretch(edl: Edl, trackIndex: number, segmentId: string, ratio: number): Edl {
  const track = trackAt(edl, trackIndex);
  const seg = track.segments.find((s) => s.id === segmentId);
  if (!seg || seg.locked === true) return edl;
  const clamped = clampStretch(ratio);
  if (clamped === (seg.stretch ?? 1)) return edl; // unchanged
  const newLength = segmentLength({ ...seg, stretch: clamped });
  for (const other of track.segments) {
    if (other.id === segmentId) continue;
    if (overlaps(seg.positionFrames, newLength, other.positionFrames, segmentLength(other)))
      return edl; // refused — the user makes room first (FR-012)
  }
  const fades = clampedFades(seg.fadeInFrames, seg.fadeOutFrames, newLength);
  return withTrack(
    edl,
    trackIndex,
    track.segments.map((s) =>
      s.id === segmentId ? { ...s, stretch: clamped === 1 ? undefined : clamped, ...fades } : s,
    ),
  );
}

/**
 * Apply a gain to a RANGE of a segment (Sprint 21, US1; FR-002): the segment splits at the range
 * bounds (via {@link splitSegment} — markers/fades partition as usual) and only the middle span gets
 * the new level; the head/tail keep their source offsets and prior gain. A range covering the whole
 * segment sets the gain without splitting. Locked ⇒ no-op. Returns a new `Edl`.
 */
export function applyGainToRange(
  edl: Edl,
  trackIndex: number,
  segmentId: string,
  rangeStartFrames: number,
  rangeEndFrames: number,
  db: number,
  newId: () => string,
): Edl {
  const track = trackAt(edl, trackIndex);
  const seg = track.segments.find((s) => s.id === segmentId);
  if (!seg || seg.locked === true) return edl;
  const start = seg.positionFrames;
  const end = start + segmentLength(seg);
  const rStart = Math.max(start, Math.round(Math.min(rangeStartFrames, rangeEndFrames)));
  const rEnd = Math.min(end, Math.round(Math.max(rangeStartFrames, rangeEndFrames)));
  if (rEnd <= rStart) return edl; // the range does not overlap the segment

  // Split at the range end first (the left piece keeps `segmentId`), then at the range start; the
  // piece that appears in the second split IS the middle span (or the original when rStart == start).
  const afterEnd = splitSegment(edl, trackIndex, segmentId, rEnd, newId);
  const idsAfterEnd = new Set(trackAt(afterEnd, trackIndex).segments.map((s) => s.id));
  const afterBoth = splitSegment(afterEnd, trackIndex, segmentId, rStart, newId);
  const appeared = trackAt(afterBoth, trackIndex).segments.find((s) => !idsAfterEnd.has(s.id));
  const middleId = appeared?.id ?? segmentId;
  return setSegmentGain(afterBoth, [{ trackIndex, segmentId: middleId }], db);
}

export interface MergeExtent {
  /** Earliest member position (project frames) — where the merged segment lands. */
  readonly spanStart: number;
  /** Latest member end (project frames, exclusive) — the render span's end. */
  readonly spanEnd: number;
  /** The TOPMOST involved track (lowest index) — where the merged segment lands (Q10). */
  readonly targetTrackIndex: number;
}

/**
 * Compute a merge's extent (Sprint 22 US2, FR-006/FR-007): the span [min position, max end] over
 * the members and the TOPMOST involved track. Returns null (refused) when there are fewer than two
 * members, any member is missing/locked, or an UNSELECTED segment on the target track overlaps the
 * span — except a pure boundary-crossfade overlap (an unselected neighbour joined to the selection
 * by a crossfade region survives the merge on the merged edge — spec edge case).
 */
export function mergeExtent(edl: Edl, refs: readonly SegmentRef[]): MergeExtent | null {
  if (refs.length < 2) return null;
  const members: Array<{ seg: Segment; trackIndex: number }> = [];
  for (const r of refs) {
    const seg = findSegment(edl, r);
    if (!seg || seg.locked === true) return null;
    members.push({ seg, trackIndex: r.trackIndex });
  }
  const spanStart = Math.min(...members.map((m) => m.seg.positionFrames));
  const spanEnd = Math.max(...members.map((m) => m.seg.positionFrames + segmentLength(m.seg)));
  const targetTrackIndex = Math.min(...members.map((m) => m.trackIndex));
  const memberIds = new Set(refs.filter((r) => r.trackIndex === targetTrackIndex).map((r) => r.segmentId));
  const target = edl.tracks.find((t) => t.index === targetTrackIndex);
  if (!target) return null;

  const targetMembers = members.filter((m) => m.trackIndex === targetTrackIndex);
  const earliest = targetMembers.reduce<Segment | undefined>(
    (best, m) => (best === undefined || m.seg.positionFrames < best.positionFrames ? m.seg : best),
    undefined,
  );
  for (const s of target.segments) {
    if (memberIds.has(s.id)) continue;
    const sEnd = s.positionFrames + segmentLength(s);
    if (!(s.positionFrames < spanEnd && spanStart < sEnd)) continue; // clear of the span
    if (s.positionFrames >= spanStart) {
      // Follower joined to the selection's tail by ITS crossfade — allowed; anything else refuses.
      const joined =
        s.crossfadeCurve !== undefined && crossfadeOverlapFrames(target, s.id) >= spanEnd - s.positionFrames;
      if (!joined) return null;
    } else {
      // Predecessor overlapping the span head — allowed only inside the earliest member's crossfade.
      const headOverlap =
        earliest?.crossfadeCurve !== undefined ? crossfadeOverlapFrames(target, earliest.id) : 0;
      if (sEnd - spanStart > headOverlap) return null;
    }
  }
  return { spanStart, spanEnd, targetTrackIndex };
}

/**
 * Replace the merge members with ONE segment referencing the newly-rendered edit asset (Sprint 22
 * US2, FR-006): lands at the extent's start on the TOPMOST involved track; fully emptied tracks are
 * KEPT (Q10 — never auto-deleted); the earliest member's head crossfade (toward an unselected
 * predecessor) is inherited by the merged segment so the join still plays. Pure — one value in, one
 * out (a single undo step at the store).
 */
export function applyMerge(
  edl: Edl,
  refs: readonly SegmentRef[],
  asset: { id: string; frames: number },
  extent: MergeExtent,
  newSegmentId: string,
): Edl {
  const targets = new Set(refs.map((r) => refKey(r.trackIndex, r.segmentId)));
  const targetTrack = edl.tracks.find((t) => t.index === extent.targetTrackIndex);
  const earliestMember = targetTrack?.segments
    .filter((s) => targets.has(refKey(extent.targetTrackIndex, s.id)))
    .reduce<Segment | undefined>(
      (best, s) => (best === undefined || s.positionFrames < best.positionFrames ? s : best),
      undefined,
    );
  const merged: Segment = {
    id: newSegmentId,
    sourceFileId: asset.id,
    sourceKind: 'asset',
    sourceInFrames: 0,
    sourceOutFrames: asset.frames,
    positionFrames: extent.spanStart,
    ...(earliestMember?.crossfadeCurve !== undefined ? { crossfadeCurve: earliestMember.crossfadeCurve } : {}),
  };
  return {
    ...edl,
    tracks: edl.tracks.map((t) => {
      const kept = t.segments.filter((s) => !targets.has(refKey(t.index, s.id)));
      return t.index === extent.targetTrackIndex ? { ...t, segments: [...kept, merged] } : { ...t, segments: kept };
    }),
  };
}

/**
 * The gain that lifts a measured peak to the target ceiling (Sprint 21, US3; FR-007/FR-008):
 * `ceiling − peak`, clamped to the segment range (so very quiet material tops out at +24 dB and an
 * already-loud peak gets ≤ 0 — never pushed past the ceiling). A silent peak (−Infinity, no
 * measurable sample) yields 0 — normalize is a NO-OP on silence, never a divide-by-zero.
 */
export function normalizeGain(
  peakDb: number,
  ceilingDb = 0,
  maxGainDb: number = SEGMENT_GAIN_MAX_DB,
): number {
  if (!Number.isFinite(peakDb)) return 0;
  return Math.min(maxGainDb, Math.max(SEGMENT_GAIN_MIN_DB, ceilingDb - peakDb));
}

/** True if any segment on the track is locked — the UI confirms before deleting such a lane (FR-013). */
export function trackHasLockedSegments(edl: Edl, trackIndex: number): boolean {
  return edl.tracks.find((t) => t.index === trackIndex)?.segments.some((s) => s.locked === true) === true;
}

/** Set a track's default output (playback) level in dB, clamped to the valid range (FR-015). */
export function setTrackOutputLevel(edl: Edl, trackIndex: number, db: number): Edl {
  trackAt(edl, trackIndex); // throws if the track is absent
  return {
    ...edl,
    tracks: edl.tracks.map((t) => (t.index === trackIndex ? { ...t, outputLevelDb: clampDb(db) } : t)),
  };
}

/** Set a track's default input (record) level in dB, clamped to the valid range (FR-016). */
export function setTrackInputLevel(edl: Edl, trackIndex: number, db: number): Edl {
  trackAt(edl, trackIndex); // throws if the track is absent
  return {
    ...edl,
    tracks: edl.tracks.map((t) => (t.index === trackIndex ? { ...t, inputLevelDb: clampDb(db) } : t)),
  };
}

/**
 * Remove a track and all its segments, re-indexing the remaining lanes to stay contiguous (FR-003).
 * If that removed the last track, seed a fresh empty track so the edit is never zero-track
 * (never-zero invariant — bring-in stays possible on an empty edit).
 */
export function removeTrack(edl: Edl, trackIndex: number): Edl {
  const remaining = edl.tracks.filter((t) => t.index !== trackIndex).map((t, i) => ({ ...t, index: i }));
  const tracks = remaining.length > 0 ? remaining : [emptyTrack(DEFAULT_TRACK_ID, 0)];
  return { ...edl, tracks };
}

/**
 * Set (or clear) a segment's reversible stereo phase fix (envelope v2, FR-019). Non-destructive:
 * only flips a flag; never touches geometry or source bytes. Returns a new `Edl`.
 */
export function setSegmentPolarity(
  edl: Edl,
  trackIndex: number,
  segmentId: string,
  inverted: boolean,
): Edl {
  const track = trackAt(edl, trackIndex);
  if (!track.segments.some((s) => s.id === segmentId))
    throw new InvalidEdlError(`No segment ${segmentId} on track ${trackIndex}.`);
  return withTrack(
    edl,
    trackIndex,
    track.segments.map((s) => (s.id === segmentId ? { ...s, polarityInverted: inverted } : s)),
  );
}
