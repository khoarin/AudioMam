/**
 * Pure, framework-free playback-schedule computer for the editor (Sprint 16, feature 024).
 *
 * Turns an `Edl` + a start position + a rate into an ordered list of `ScheduleEntry`s that the
 * Web-Audio glue (`playbackEngine.ts`) schedules as `AudioBufferSourceNode`s. No Web Audio, no DOM —
 * unit-tested in isolation (research §2). All timeline timing uses the project sample rate
 * (`edl.timeline.sampleRate`), consistent with how the Sprint-15 timeline lays segments out; source
 * in/out stay in SOURCE frames so the engine can convert them via each decoded buffer's own rate.
 */

import { type Edl, dbToGain, segmentLength } from './edlModel';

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
    for (const seg of track.segments) {
      const len = segmentLength(seg);
      const segStart = seg.positionFrames;
      const segEnd = segStart + len;
      if (segEnd <= start) continue; // fully before the playhead — skip

      // Frames trimmed off the front when the playhead sits inside the segment.
      const trim = Math.max(0, start - segStart);
      const whenFrames = Math.max(0, segStart - start);
      entries.push({
        sourceFileId: seg.sourceFileId,
        trackIndex: track.index,
        whenSeconds: whenFrames / sampleRate / rate,
        sourceInFrames: seg.sourceInFrames + trim,
        sourceOutFrames: seg.sourceOutFrames,
        polarityInverted: seg.polarityInverted === true,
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
 * `before` = ~2 s up to the selection start; `after` = ~2 s from the selection end; `start`/`end`
 * play from the selection start / up to the selection end. A zero-length selection degrades to a
 * point (before/start begin at that point; after/end end at it).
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
      return { startFrames: outF, endFrames: clamp(outF + roll) };
    case 'start':
      return { startFrames: inF, endFrames: outF > inF ? outF : editEnd };
    case 'end':
      return { startFrames: outF > inF ? inF : 0, endFrames: outF };
  }
}
