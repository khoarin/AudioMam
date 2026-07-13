import {
  assertNonDegenerate,
  clampDb,
  EDL_VERSION,
  InvalidEdlError,
  isFadeCurve,
  isSegmentColor,
  LEVEL_DEFAULT_DB,
  LEVEL_MAX_DB,
  LEVEL_MIN_DB,
  SEGMENT_GAIN_MAX_DB,
  SEGMENT_GAIN_MIN_DB,
  SEGMENT_NAME_MAX,
  SegmentOverlapError,
  segmentLength,
  SOURCE_KINDS,
  STRETCH_MAX,
  STRETCH_MIN,
} from './core';
import type { Edl, Segment, Track } from './core';

/** Throw unless the track's per-track levels are absent or within the valid dB range (v3). */
function validateTrackLevels(track: Track): void {
  for (const level of [track.outputLevelDb, track.inputLevelDb]) {
    if (level !== undefined && (!Number.isFinite(level) || level < LEVEL_MIN_DB || level > LEVEL_MAX_DB))
      throw new InvalidEdlError(`Track level must be within [${LEVEL_MIN_DB}, ${LEVEL_MAX_DB}] dB.`);
  }
}

/** Throw unless a segment's v4 metadata (name/color/locked) is well-formed. Non-geometric. */
function validateSegmentMeta(seg: Segment): void {
  if (seg.name !== undefined && (typeof seg.name !== 'string' || seg.name.length > SEGMENT_NAME_MAX))
    throw new InvalidEdlError(`Segment name must be a string ≤ ${SEGMENT_NAME_MAX} characters.`);
  if (seg.color !== undefined && !isSegmentColor(seg.color))
    throw new InvalidEdlError('Segment color must be one of the design-system palette tokens.');
  if (seg.locked !== undefined && typeof seg.locked !== 'boolean')
    throw new InvalidEdlError('Segment locked must be a boolean.');
  if (seg.markers !== undefined) {
    if (!Array.isArray(seg.markers)) throw new InvalidEdlError('Segment markers must be an array.');
    for (const m of seg.markers) {
      if (!Number.isInteger(m.frameInSource) || m.frameInSource < seg.sourceInFrames || m.frameInSource >= seg.sourceOutFrames)
        throw new InvalidEdlError('Marker frameInSource must be an integer within the segment window.');
      if (m.name !== undefined && (typeof m.name !== 'string' || m.name.length > SEGMENT_NAME_MAX))
        throw new InvalidEdlError(`Marker name must be a string ≤ ${SEGMENT_NAME_MAX} characters.`);
    }
  }
  validateSegmentProcessing(seg);
}

/** Throw unless a segment's v6 processing fields (gain/pan/fades/stretch) are well-formed. */
function validateSegmentProcessing(seg: Segment): void {
  if (seg.gainDb !== undefined && (!Number.isFinite(seg.gainDb) || seg.gainDb < SEGMENT_GAIN_MIN_DB || seg.gainDb > SEGMENT_GAIN_MAX_DB))
    throw new InvalidEdlError(`Segment gainDb must be within [${SEGMENT_GAIN_MIN_DB}, ${SEGMENT_GAIN_MAX_DB}] dB.`);
  if (seg.pan !== undefined && (!Number.isFinite(seg.pan) || seg.pan < -1 || seg.pan > 1))
    throw new InvalidEdlError('Segment pan must be within [-1, 1].');
  if (seg.stretch !== undefined && (!Number.isFinite(seg.stretch) || seg.stretch < STRETCH_MIN || seg.stretch > STRETCH_MAX))
    throw new InvalidEdlError(`Segment stretch must be within [${STRETCH_MIN}, ${STRETCH_MAX}].`);
  const length = segmentLength(seg);
  for (const fade of [seg.fadeInFrames, seg.fadeOutFrames]) {
    if (fade !== undefined && (!Number.isInteger(fade) || fade < 0 || fade > length))
      throw new InvalidEdlError('Segment fades must be non-negative integers within the timeline length.');
  }
  if ((seg.fadeInFrames ?? 0) + (seg.fadeOutFrames ?? 0) > length)
    throw new InvalidEdlError('Segment fade-in plus fade-out must not exceed the timeline length.');
  // v7 (Sprint 22): curve shapes and the source-kind discriminator are closed enums.
  for (const curve of [seg.crossfadeCurve, seg.fadeInCurve, seg.fadeOutCurve]) {
    if (curve !== undefined && !isFadeCurve(curve))
      throw new InvalidEdlError('Segment curve must be linear, logarithmic, or sinusoidal.');
  }
  if (seg.sourceKind !== undefined && !(SOURCE_KINDS as readonly string[]).includes(seg.sourceKind))
    throw new InvalidEdlError("Segment sourceKind must be 'file' or 'asset'.");
}

/**
 * Throw unless every segment on a track is sample-accurate, non-degenerate, and — since v7 —
 * OVERLAP-IFF-CROSSFADE (Sprint 22, FR-001/FR-002): two CONSECUTIVE segments may overlap only when
 * the later carries `crossfadeCurve`, the overlap never exceeds the shorter segment, chained
 * crossfade regions never meet inside a segment, and the fades at a crossfaded join are absent (the
 * crossfade IS the fade there). A document with no `crossfadeCurve` validates exactly as v6.
 */
function validateTrackSegments(track: Track): void {
  const sorted = [...track.segments].sort((a, b) => a.positionFrames - b.positionFrames);
  for (let i = 0; i < sorted.length; i++) {
    assertNonDegenerate(sorted[i].sourceInFrames, sorted[i].sourceOutFrames);
    validateSegmentMeta(sorted[i]);
    if (!Number.isInteger(sorted[i].positionFrames) || sorted[i].positionFrames < 0)
      throw new InvalidEdlError('Segment positionFrames must be a non-negative integer.');
    if (i === 0) continue;
    const prev = sorted[i - 1];
    const cur = sorted[i];
    const overlap = prev.positionFrames + segmentLength(prev) - cur.positionFrames;
    if (overlap <= 0) continue; // gap or abut — always legal
    if (cur.crossfadeCurve === undefined)
      throw new SegmentOverlapError('Segments overlap on the same track.');
    if (overlap > Math.min(segmentLength(prev), segmentLength(cur)))
      throw new SegmentOverlapError('Crossfade overlap exceeds the shorter segment.');
    // Chain rule: the previous segment's own head crossfade region and this overlap must not meet.
    const prevHead =
      i >= 2 && prev.crossfadeCurve !== undefined
        ? Math.max(0, sorted[i - 2].positionFrames + segmentLength(sorted[i - 2]) - prev.positionFrames)
        : 0;
    if (prevHead + overlap > segmentLength(prev))
      throw new SegmentOverlapError('Adjacent crossfade regions meet inside a segment.');
    // The crossfade replaces the fades at the join (FR-002 exclusivity)…
    if ((cur.fadeInFrames ?? 0) > 0)
      throw new InvalidEdlError('A crossfaded join replaces the incoming fade-in.');
    if ((prev.fadeOutFrames ?? 0) > 0)
      throw new InvalidEdlError('A crossfaded join replaces the outgoing fade-out.');
    // …and each side's OTHER fade must still fit beside the crossfade region.
    if (overlap + (cur.fadeOutFrames ?? 0) > segmentLength(cur))
      throw new InvalidEdlError('Crossfade region plus fade-out exceeds the incoming segment.');
    if ((prev.fadeInFrames ?? 0) + overlap > segmentLength(prev))
      throw new InvalidEdlError('Fade-in plus crossfade region exceeds the outgoing segment.');
  }
}

/** Throw if any invariant is violated (unknown version, bad rate, degenerate segment, overlap, level). */
export function validateEdl(edl: Edl): void {
  if (edl.version !== EDL_VERSION)
    throw new InvalidEdlError(`Unsupported EDL version ${String((edl as Edl).version)}.`);
  if (!edl.timeline || !Number.isInteger(edl.timeline.sampleRate) || edl.timeline.sampleRate <= 0)
    throw new InvalidEdlError('EDL timeline.sampleRate must be a positive integer.');
  if (!Array.isArray(edl.tracks)) throw new InvalidEdlError('EDL tracks must be an array.');
  for (const track of edl.tracks) {
    validateTrackLevels(track);
    validateTrackSegments(track);
  }
}

/**
 * Timeline-frame overlap between a segment and its PREDECESSOR on the track — the crossfade's
 * duration when the segment carries `crossfadeCurve` (envelope v7: duration IS the geometry, one
 * degree of freedom). 0 when there is no predecessor or the pair does not overlap.
 */
export function crossfadeOverlapFrames(track: Track, segmentId: string): number {
  const sorted = [...track.segments].sort((a, b) => a.positionFrames - b.positionFrames);
  const i = sorted.findIndex((s) => s.id === segmentId);
  if (i <= 0) return 0;
  const prev = sorted[i - 1];
  return Math.max(0, prev.positionFrames + segmentLength(prev) - sorted[i].positionFrames);
}

/**
 * Canonical form for persistence (v7): a `crossfadeCurve` whose overlap is ZERO is inert (tolerated
 * in memory so moves that close a gap need not clear fields atomically) and is dropped on serialize
 * — contract edl-envelope-v7. Returns the ORIGINAL edl when nothing needed dropping.
 */
function canonicalize(edl: Edl): Edl {
  let changed = false;
  const tracks = edl.tracks.map((t) => {
    let trackChanged = false;
    const segments = t.segments.map((s) => {
      if (s.crossfadeCurve === undefined || crossfadeOverlapFrames(t, s.id) > 0) return s;
      trackChanged = true;
      const rest = { ...s } as Record<string, unknown>;
      delete rest.crossfadeCurve;
      return rest as unknown as Segment;
    });
    if (!trackChanged) return t;
    changed = true;
    return { ...t, segments };
  });
  return changed ? { ...edl, tracks } : edl;
}

export function serialize(edl: Edl): string {
  return JSON.stringify(canonicalize(edl));
}

interface RawEnvelope {
  timeline: Edl['timeline'];
  tracks: readonly Track[];
}

/**
 * Upgrade a Sprint-15 v1 envelope: default every segment's `polarityInverted` to false (the v2
 * step) — track levels are then defaulted by the v2→v3 upgrade. v1 saved edits reopen cleanly.
 */
function upgradeV1ToV2(raw: RawEnvelope): RawEnvelope {
  return {
    timeline: raw.timeline,
    tracks: (raw.tracks ?? []).map((t) => ({
      ...t,
      segments: (t.segments ?? []).map((s) => ({ ...s, polarityInverted: s.polarityInverted === true })),
    })),
  };
}

/**
 * Upgrade a v2 envelope toward v3: default every track's `outputLevelDb`/`inputLevelDb` to 0 dB
 * (unity). Returns a raw envelope so the v3→v4 step can finalize the version (data-model §3).
 */
function upgradeV2ToV3(raw: RawEnvelope): RawEnvelope {
  return {
    timeline: raw.timeline,
    tracks: (raw.tracks ?? []).map((t) => ({
      ...t,
      outputLevelDb: clampDb(t.outputLevelDb ?? LEVEL_DEFAULT_DB),
      inputLevelDb: clampDb(t.inputLevelDb ?? LEVEL_DEFAULT_DB),
    })),
  };
}

/**
 * Upgrade a v3 envelope toward v4 (Sprint 18): the new per-segment fields (`name`/`color`/`locked`)
 * are optional and remain absent ⇒ defaults. Returns a raw envelope so the v4→v5 step finalizes the
 * version; v1/v2/v3 saved edits reopen cleanly (data-model §3, contract edl-envelope-v4).
 */
function upgradeV3ToV4(raw: RawEnvelope): RawEnvelope {
  return { timeline: raw.timeline, tracks: raw.tracks ?? [] };
}

/**
 * Upgrade a v4 envelope toward v5 (Sprint 19): the per-segment `markers` field is optional and
 * remains absent ⇒ no markers. Returns a raw envelope so the v5→v6 step finalizes the version.
 */
function upgradeV4ToV5(raw: RawEnvelope): RawEnvelope {
  return { timeline: raw.timeline, tracks: raw.tracks ?? [] };
}

/**
 * Upgrade a v5 envelope toward v6 (Sprint 21): the per-segment processing fields
 * (`gainDb`/`pan`/`fadeInFrames`/`fadeOutFrames`/`stretch`) are optional and remain absent ⇒ unity /
 * center / no fade / no stretch. Returns a raw envelope so the v6→v7 step finalizes the version.
 */
function upgradeV5ToV6(raw: RawEnvelope): RawEnvelope {
  return { timeline: raw.timeline, tracks: raw.tracks ?? [] };
}

/**
 * Upgrade a v6 envelope to v7 (Sprint 22): set `version = 7`. The new per-segment fields
 * (`crossfadeCurve`/`fadeInCurve`/`fadeOutCurve`/`sourceKind`) are optional and remain absent ⇒
 * hard cuts / linear fades / catalog-file sources; v1–v6 saved edits reopen cleanly and become v7 on
 * the next save (data-model §1, contract edl-envelope-v7).
 */
function upgradeV6ToV7(raw: RawEnvelope): Edl {
  return { version: EDL_VERSION, timeline: raw.timeline, tracks: raw.tracks ?? [] };
}

/**
 * Parse + validate a stored envelope; throws `InvalidEdlError` on malformed/unknown/invalid input.
 * Accepts v1–v6 (upgraded to v7) and v7; any other version is rejected. A v7 document is returned
 * as-is (no field injection) so `serialize`/`parse` round-trips to an identical value (after the
 * zero-overlap crossfade canonicalization `serialize` applies).
 */
export function parse(json: string): Edl {
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    throw new InvalidEdlError('EDL document is not well-formed JSON.');
  }
  if (typeof raw !== 'object' || raw === null)
    throw new InvalidEdlError('Unrecognized EDL document (missing or unsupported version).');
  const version = (raw as { version?: unknown }).version;
  let edl: Edl;
  if (version === 1) edl = upgradeV6ToV7(upgradeV5ToV6(upgradeV4ToV5(upgradeV3ToV4(upgradeV2ToV3(upgradeV1ToV2(raw as RawEnvelope))))));
  else if (version === 2) edl = upgradeV6ToV7(upgradeV5ToV6(upgradeV4ToV5(upgradeV3ToV4(upgradeV2ToV3(raw as RawEnvelope)))));
  else if (version === 3) edl = upgradeV6ToV7(upgradeV5ToV6(upgradeV4ToV5(upgradeV3ToV4(raw as RawEnvelope))));
  else if (version === 4) edl = upgradeV6ToV7(upgradeV5ToV6(upgradeV4ToV5(raw as RawEnvelope)));
  else if (version === 5) edl = upgradeV6ToV7(upgradeV5ToV6(raw as RawEnvelope));
  else if (version === 6) edl = upgradeV6ToV7(raw as RawEnvelope);
  else if (version === EDL_VERSION) edl = raw as Edl;
  else throw new InvalidEdlError('Unrecognized EDL document (missing or unsupported version).');
  validateEdl(edl);
  return edl;
}
