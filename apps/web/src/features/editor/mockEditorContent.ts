/**
 * Static, purely-visual mock content for the Sprint 3A editor shell — no audio, no decode, no EDL
 * (FR-002). These view models are shaped like the real data later sprints (S4 decode, S18+ engine)
 * will supply, so components populate in place without re-architecting the layout (FR-012).
 */

export interface TrackStates {
  arm: boolean;
  solo: boolean;
  mute: boolean;
  record: boolean;
}

export interface EditorClip {
  id: string;
  label: string;
  /** Lane-relative position in arbitrary units — visual placement only. */
  start: number;
  /** Block width in arbitrary units — visual only. */
  length: number;
  /** One sample clip is selected to exercise the `clip` vs `clip-selected` palette. */
  selected: boolean;
}

export interface EditorTrack {
  id: string;
  name: string;
  clips: EditorClip[];
  states: TrackStates;
}

export interface MeterReading {
  id: string;
  /** Static "at rest" level, 0–1 — drives the meter-low/mid/high bands. */
  level: number;
}

export type WaveformStatus = 'empty';

export interface WaveformState {
  status: WaveformStatus;
}

const restingStates: TrackStates = { arm: false, solo: false, mute: false, record: false };

/** A few representative mock tracks — one carries a long Vietnamese name to prove FR-010 (no break). */
export const mockTracks: EditorTrack[] = [
  {
    id: 'track-1',
    name: 'Narration',
    states: { ...restingStates, arm: true },
    clips: [
      { id: 'clip-1a', label: 'Intro', start: 0, length: 18, selected: true },
      { id: 'clip-1b', label: 'Body', start: 22, length: 30, selected: false },
    ],
  },
  {
    id: 'track-2',
    name: 'Bản tin thời sự buổi sáng — phần phỏng vấn khách mời đặc biệt',
    states: { ...restingStates, solo: true },
    clips: [{ id: 'clip-2a', label: 'Phỏng vấn', start: 6, length: 40, selected: false }],
  },
  {
    id: 'track-3',
    name: 'Music bed',
    states: { ...restingStates, mute: true },
    clips: [
      { id: 'clip-3a', label: 'Bed A', start: 0, length: 24, selected: false },
      { id: 'clip-3b', label: 'Bed B', start: 30, length: 24, selected: false },
    ],
  },
];

/** Stereo meters at rest (low level). */
export const mockMeters: MeterReading[] = [
  { id: 'L', level: 0.18 },
  { id: 'R', level: 0.12 },
];

export const mockWaveform: WaveformState = { status: 'empty' };
