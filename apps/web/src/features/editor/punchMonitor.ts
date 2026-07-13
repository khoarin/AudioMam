import type { LivePeaks } from './engine/liveMeter';
import type { StereoLevel } from './engine/recordingSession';

/**
 * Module-level registry for the LIVE punch-monitoring feed (spec 030 UX follow-up) — the same
 * singleton pattern as `recordingController`. `PunchControls` (which owns the punch session)
 * registers the feed when a ride starts and clears it when the ride ends; the timeline's
 * `PunchRegionOverlay` (live waveform) and the `MeterBridge` (live VU) read it via rAF-polling
 * hooks. Mutable-ref plumbing, NOT store state: live audio telemetry at rAF rate must never churn
 * Zustand subscribers (front-end constitution §V).
 */

export interface PunchMonitorFeed {
  /** Rolling scrolling-peaks window of the take-so-far (grown by the session's capture tap). */
  peaksRef: { current: LivePeaks };
  /** Live input level (L/R peak) from the capture session. */
  levels: () => StereoLevel;
}

let feed: PunchMonitorFeed | null = null;

/** Register (or clear, with `null`) the active punch-monitor feed. */
export function registerPunchMonitor(next: PunchMonitorFeed | null): void {
  feed = next;
}

/** The active feed, or null when no punch ride is running. */
export function getPunchMonitor(): PunchMonitorFeed | null {
  return feed;
}
