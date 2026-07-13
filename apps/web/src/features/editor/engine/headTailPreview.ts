import { type Segment, segmentLength } from './edlModel';

/**
 * Head/tail preview (Sprint 19, feature 027, FR-017): audition a short window at the start or end of
 * a segment, reusing the Sprint-16 `playRange` audition. Pure range math — no DOM, unit-tested.
 */

/** The fixed preview window (a short fixed default; matches the Sprint-16 play-around 2 s span). */
export const PREVIEW_WINDOW_SECONDS = 2;

/**
 * The timeline range `[startFrames, endFrames)` to audition for a segment's head or tail. Clamped to
 * the segment, so a segment shorter than the window plays whole (FR-017 edge).
 */
export function headTailRange(
  segment: Pick<Segment, 'positionFrames' | 'sourceInFrames' | 'sourceOutFrames'>,
  edge: 'head' | 'tail',
  windowFrames: number,
): { startFrames: number; endFrames: number } {
  const length = segmentLength(segment);
  const end = segment.positionFrames + length;
  const window = Math.min(Math.max(0, windowFrames), length);
  return edge === 'head'
    ? { startFrames: segment.positionFrames, endFrames: segment.positionFrames + window }
    : { startFrames: end - window, endFrames: end };
}
