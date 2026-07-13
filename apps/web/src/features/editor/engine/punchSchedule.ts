/**
 * Pure, framework-free punch-program computer (Sprint 20, feature 030 — US1, FR-002).
 *
 * A punch plays a ~2 s pre-roll up to the in-point, captures across [in,out) while the OTHER tracks
 * keep playing as the timing reference, auto-releases at the out-point, and plays a ~2 s post-roll.
 * The armed track is silent INSIDE the region ("mute-by-omission", research §2): rather than gain
 * automation, this module derives a playback-only EDL with the armed track's segments trimmed/
 * excluded across the region — a straddling segment plays up to the in-point and resumes after the
 * out-point — and the unchanged `playbackEngine` simply plays it. No Web Audio, no DOM.
 */

import { type Edl, type Segment, segmentLength } from './edlModel';
import { PLAY_AROUND_ROLL_SECONDS, editEndFrames } from './playbackSchedule';

export interface PunchRegion {
  readonly inFrames: number;
  readonly outFrames: number;
}

export interface PunchProgram {
  /** Playback-only EDL surgery: the armed track muted inside [in,out); other tracks untouched. */
  readonly edl: Edl;
  /** Where reference playback starts: ~2 s before the in-point, clamped at frame 0 (FR-002). */
  readonly prerollStartFrames: number;
  readonly inFrames: number;
  readonly outFrames: number;
  /** Where playback stops: ~2 s past the out-point, clamped to existing content (≥ out). */
  readonly postrollEndFrames: number;
}

/** Trim/exclude one track's segments across [in,out) — the playback-only mute-by-omission surgery. */
function excludeRegionOnTrack(edl: Edl, trackIndex: number, region: PunchRegion): Edl {
  const rIn = region.inFrames;
  const rOut = region.outFrames;
  return {
    ...edl,
    tracks: edl.tracks.map((track) => {
      if (track.index !== trackIndex) return track;
      const segments: Segment[] = [];
      for (const seg of track.segments) {
        const segStart = seg.positionFrames;
        const segEnd = segStart + segmentLength(seg);
        if (segEnd <= rIn || segStart >= rOut) {
          segments.push(seg); // fully outside the region
          continue;
        }
        // Head part: plays up to the in-point (pre-roll reference).
        if (segStart < rIn) segments.push({ ...seg, sourceOutFrames: seg.sourceInFrames + (rIn - segStart) });
        // Tail part: resumes at the out-point (post-roll reference); source offset advanced.
        if (segEnd > rOut)
          segments.push({ ...seg, sourceInFrames: seg.sourceInFrames + (rOut - segStart), positionFrames: rOut });
        // The span inside [in,out) is omitted — the armed track is silent there during capture.
      }
      return { ...track, segments };
    }),
  };
}

/**
 * Compute the punch program: roll windows (reusing the Sprint-24 `PLAY_AROUND_ROLL_SECONDS` = 2 s,
 * clamped at content edges — a roll plays whatever exists, possibly nothing) plus the playback-only
 * EDL with the armed track muted inside the region. Pure; never mutates the input.
 */
export function punchProgram(edl: Edl, armedTrackIndex: number, region: PunchRegion): PunchProgram {
  const sampleRate = edl.timeline.sampleRate;
  const roll = Math.round(PLAY_AROUND_ROLL_SECONDS * sampleRate);
  const inFrames = Math.max(0, Math.round(region.inFrames));
  const outFrames = Math.max(inFrames, Math.round(region.outFrames));
  const editEnd = editEndFrames(edl);
  return {
    edl: excludeRegionOnTrack(edl, armedTrackIndex, { inFrames, outFrames }),
    prerollStartFrames: Math.max(0, inFrames - roll),
    inFrames,
    outFrames,
    // Post-roll plays the arrangement past the out-point, clamped to content — never before out.
    postrollEndFrames: Math.max(outFrames, Math.min(outFrames + roll, editEnd)),
  };
}

export interface RecordedSpan {
  readonly inFrames: number;
  readonly endFrames: number;
}

/**
 * The actually-recorded span of a punch take: in→out for a full punch (auto punch-out), in→stop for
 * an early manual Stop (FR-007). `stopFrames` is clamped into [in,out]; `null` means no early stop.
 */
export function recordedSpan(region: PunchRegion, stopFrames: number | null): RecordedSpan {
  const inFrames = region.inFrames;
  const endFrames =
    stopFrames === null ? region.outFrames : Math.max(inFrames, Math.min(region.outFrames, Math.round(stopFrames)));
  return { inFrames, endFrames };
}
