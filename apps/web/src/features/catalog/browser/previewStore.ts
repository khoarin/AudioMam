import { create } from 'zustand';
import type { FileEntry } from '@lib/apiClient';
import { startPlayback } from './audio/previewEngine';
import type { PlaybackHandle } from './audio/previewEngine';

export type PreviewStatus = 'playing' | 'paused';

interface PreviewCurrent {
  readonly file: FileEntry;
  readonly status: PreviewStatus;
  readonly positionMs: number;
}

interface PreviewState {
  readonly current: PreviewCurrent | null;
  /** Start previewing; stops any other preview first (FR-016). No-op for empty entries. */
  play(file: FileEntry): void;
  pause(): void;
  resume(): void;
  stop(): void;
}

let playback: PlaybackHandle | null = null;

/**
 * Single-active-preview controller (Sprint 9 US3): linear play/pause/resume/stop with a visible
 * position — no seeking this sprint. The engine (native <audio> or WASM MP2 path) lives behind
 * `startPlayback`; this store owns only the state machine.
 */
export const usePreviewStore = create<PreviewState>()((set, get) => ({
  current: null,

  play(file) {
    if (!file.media) return;
    playback?.stop();
    // State first: the engine may report a position synchronously on start.
    set({ current: { file, status: 'playing', positionMs: 0 } });
    playback = startPlayback(file, {
      onPosition: (positionMs) =>
        set((state) => (state.current ? { current: { ...state.current, positionMs } } : state)),
      onEnded: () => {
        playback = null;
        set({ current: null });
      },
      onError: () => {
        playback = null;
        set({ current: null });
      },
    });
  },

  pause() {
    if (get().current?.status !== 'playing') return;
    playback?.pause();
    set((state) => (state.current ? { current: { ...state.current, status: 'paused' } } : state));
  },

  resume() {
    if (get().current?.status !== 'paused') return;
    playback?.resume();
    set((state) => (state.current ? { current: { ...state.current, status: 'playing' } } : state));
  },

  stop() {
    playback?.stop();
    playback = null;
    set({ current: null });
  },
}));
