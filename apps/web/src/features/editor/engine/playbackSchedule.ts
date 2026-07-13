/**
 * Pure, framework-free playback-schedule computer for the editor (Sprint 16, feature 024).
 *
 * Turns an `Edl` + a start position + a rate into an ordered list of `ScheduleEntry`s that the
 * Web-Audio glue (`playbackEngine.ts`) schedules as `AudioBufferSourceNode`s. No Web Audio, no DOM —
 * unit-tested in isolation (research §2). All timeline timing uses the project sample rate
 * (`edl.timeline.sampleRate`), consistent with how the Sprint-15 timeline lays segments out; source
 * in/out stay in SOURCE frames so the engine can convert them via each decoded buffer's own rate.
 */

import { type Edl, type FadeCurve, dbToGain, segmentLength, sourceFrameAtOffset } from './edlModel';

export interface ScheduleEntry {
  readonly sourceFileId: string;
  /** The lane this entry belongs to (project track index) — the engine routes it through that lane's gain. */
  readonly trackIndex: number;
  /** When this entry starts, in seconds relative to playback start, already rate-scaled. */
  readonly whenSeconds: number;
  /** Start offset within the source, in the source's own frames (after any seek trim). */
  readonly sourceInFrames: number;
  /** End offset within the source, in the source's own frames. */
  readonly sourceOutFrames: number;
  /** Reversible stereo phase fix — engine inverts one channel when true (FR-019). */
  readonly polarityInverted: boolean;
  /** Per-segment level in dB (v6, Sprint 21) — the engine converts via `segmentDbToGain`. 0 = unity. */
  readonly gainDb: number;
  /** Stereo placement −1…+1 (v6) — the engine routes through a StereoPannerNode. 0 = center. */
  readonly pan: number;
  /**
   * Remaining fade-in ramp in seconds (v6), rate-scaled and CLAMPED when playback starts inside the
   * fade (a mid-fade start only plays the remaining ramp — never negative/oversized). 0 = none.
   */
  readonly fadeInSeconds: number;
  /** Fade-out ramp in seconds (v6), rate-scaled, clamped to the remaining playable span. 0 = none. */
  readonly fadeOutSeconds: number;
  /** Time-stretch ratio (v6) — 1 = none; the engine plays the pre-stretched buffer when ≠ 1. */
  readonly stretch: number;
  /**
   * Ramp shape of the fade-in (v7, Sprint 22): a crossfaded pair compiles into complementary curved
   * fades here (research §2), so the engines need only curve-aware gain automation. 'linear' keeps
   * the shipped `linearRampToValueAtTime` path (zero-regression).
   */
  readonly fadeInCurve: FadeCurve;
  /** Ramp shape of the fade-out (v7). */
  readonly fadeOutCurve: FadeCurve;
}

export interface Schedule {
  readonly entries: readonly ScheduleEntry[];
  /** Last timeline frame of any placed segment (project frames) — the natural end / clamp bound. */
  readonly endFrames: number;
}

/** Last timeline frame occupied by any segment across all tracks (project frames). */
export function editEndFrames(edl: Edl): number {
  let end = 0;
  for (const track of edl.tracks) {
    for (const seg of track.segments) {
      const segEnd = seg.positionFrames + segmentLength(seg);
      if (segEnd > end) end = segEnd;
    }
  }
  return end;
}

/**
 * Build the play schedule from `startFrames` (project frames) at `rate` (1 or 2). Segments fully
 * before the start are dropped; a segment straddling the start is trimmed forward (its source-in is
 * advanced and it starts at time 0). `whenSeconds` and durations are divided by `rate` so 2× plays
 * twice as fast (research §2).
 */
export function buildSchedule(edl: Edl, startFrames = 0, rate: 1 | 2 = 1): Schedule {
  const sampleRate = edl.timeline.sampleRate;
  const start = Math.max(0, Math.round(startFrames));
  const entries: ScheduleEntry[] = [];

  for (const track of edl.tracks) {
    // Position order so each segment sees its neighbours — a crossfaded pair compiles into
    // COMPLEMENTARY curved fades over the overlap (v7, Sprint 22): the outgoing side fades out and
    // the incoming side fades in, both for the overlap's duration; overlap plays natively here.
    const sorted = [...track.segments].sort((a, b) => a.positionFrames - b.positionFrames);
    for (let i = 0; i < sorted.length; i += 1) {
      const seg = sorted[i];
      const len = segmentLength(seg); // TIMELINE length (stretch-aware, v6)
      const segStart = seg.positionFrames;
      const segEnd = segStart + len;
      if (segEnd <= start) continue; // fully before the playhead — skip

      const prev = i > 0 ? sorted[i - 1] : undefined;
      const next = i + 1 < sorted.length ? sorted[i + 1] : undefined;
      const headOverlap =
        prev && seg.crossfadeCurve !== undefined
          ? Math.max(0, prev.positionFrames + segmentLength(prev) - segStart)
          : 0;
      const tailOverlap =
        next && next.crossfadeCurve !== undefined ? Math.max(0, segEnd - next.positionFrames) : 0;
      // Effective fades: a crossfade region replaces the segment's own fade at that join (FR-002).
      const effFadeIn = headOverlap > 0 ? headOverlap : (seg.fadeInFrames ?? 0);
      const effFadeInCurve: FadeCurve = headOverlap > 0 ? seg.crossfadeCurve! : (seg.fadeInCurve ?? 'linear');
      const effFadeOut = tailOverlap > 0 ? tailOverlap : (seg.fadeOutFrames ?? 0);
      const effFadeOutCurve: FadeCurve = tailOverlap > 0 ? next!.crossfadeCurve! : (seg.fadeOutCurve ?? 'linear');

      // Timeline frames trimmed off the front when the playhead sits inside the segment; the source
      // offset maps through the stretch ratio (identity when unstretched).
      const trim = Math.max(0, start - segStart);
      const whenFrames = Math.max(0, segStart - start);
      const remaining = len - trim;
      // Mid-fade start: only the REMAINING ramp plays; the fade-out clamps to the playable span (v6).
      const fadeInFrames = Math.min(remaining, Math.max(0, effFadeIn - trim));
      const fadeOutFrames = Math.min(remaining, Math.max(0, effFadeOut));
      entries.push({
        sourceFileId: seg.sourceFileId,
        trackIndex: track.index,
        whenSeconds: whenFrames / sampleRate / rate,
        sourceInFrames: sourceFrameAtOffset(seg, trim),
        sourceOutFrames: seg.sourceOutFrames,
        polarityInverted: seg.polarityInverted === true,
        gainDb: seg.gainDb ?? 0,
        pan: seg.pan ?? 0,
        fadeInSeconds: fadeInFrames / sampleRate / rate,
        fadeOutSeconds: fadeOutFrames / sampleRate / rate,
        stretch: seg.stretch ?? 1,
        fadeInCurve: effFadeInCurve,
        fadeOutCurve: effFadeOutCurve,
      });
    }
  }

  entries.sort((a, b) => a.whenSeconds - b.whenSeconds);
  return { entries, endFrames: editEndFrames(edl) };
}

/**
 * Per-track linear playback gain from each lane's `outputLevelDb` (FR-015). The engine builds one
 * `GainNode` per track from this map so lanes mix at the destination at their set levels.
 */
export function trackOutputGains(edl: Edl): Map<number, number> {
  const gains = new Map<number, number>();
  for (const track of edl.tracks) gains.set(track.index, dbToGain(track.outputLevelDb ?? 0));
  return gains;
}

/** Timeline positions (project frames) of segments whose source is unresolved, ascending (FR-025). */
export function unresolvedStopFrames(edl: Edl, unresolvedSourceIds: readonly string[]): number[] {
  if (unresolvedSourceIds.length === 0) return [];
  const unresolved = new Set(unresolvedSourceIds);
  const positions: number[] = [];
  for (const track of edl.tracks) {
    for (const seg of track.segments) {
      if (unresolved.has(seg.sourceFileId)) positions.push(seg.positionFrames);
    }
  }
  return positions.sort((a, b) => a - b);
}

/** Does the edit reference any unresolved source? (Play is blocked while true — FR-025.) */
export function hasUnresolved(edl: Edl, unresolvedSourceIds: readonly string[]): boolean {
  return unresolvedStopFrames(edl, unresolvedSourceIds).length > 0;
}

export type PlayAroundMode = 'before' | 'after' | 'start' | 'end';

/** Default play-around pre/post-roll (~2 s), per the roadmap / spec FR-015. */
export const PLAY_AROUND_ROLL_SECONDS = 2;

export interface FrameRange {
  readonly startFrames: number;
  readonly endFrames: number;
}

/**
 * Compute the frame range for a play-around mode over a selection, clamped to [0, editEnd] (FR-016):
 * `before` = ~2 s up to the selection start; `after` = from the selection end **to the end of the
 * track** (play the rest); `start`/`end` play from the selection start / up to the selection end. A
 * zero-length selection degrades to a point (before/start begin at that point; end ends at it).
 */
export function playAroundRange(
  selection: { inFrames: number; outFrames: number },
  mode: PlayAroundMode,
  sampleRate: number,
  editEnd: number,
  rollSeconds = PLAY_AROUND_ROLL_SECONDS,
): FrameRange {
  const clamp = (f: number): number => Math.max(0, Math.min(editEnd, Math.round(f)));
  const roll = Math.round(rollSeconds * sampleRate);
  const inF = clamp(Math.min(selection.inFrames, selection.outFrames));
  const outF = clamp(Math.max(selection.inFrames, selection.outFrames));

  switch (mode) {
    case 'before':
      return { startFrames: clamp(inF - roll), endFrames: inF };
    case 'after':
      // Play from the selection end to the end of the track (the rest of the edit), not a 2 s roll.
      return { startFrames: outF, endFrames: editEnd };
    case 'start':
      return { startFrames: inF, endFrames: outF > inF ? outF : editEnd };
    case 'end':
      return { startFrames: outF > inF ? inF : 0, endFrames: outF };
  }
}
