import { useCallback, useMemo } from 'react';
import { useEditorStore } from './editorStore';
import { useTransportStore } from './transportStore';
import { getPlaybackEngine, type SourceResolver } from './engine/playbackEngine';
import {
  editEndFrames,
  hasUnresolved,
  unresolvedStopFrames,
} from './engine/playbackSchedule';
import type { MediaFormat } from '@lib/apiClient';

const API_BASE = (import.meta.env.VITE_API_BASE as string | undefined) ?? '/api';

/**
 * The editor's source resolver: source id → media URL + format from the store's `sourceInfo`
 * (Sprint 16; extracted in spec 030 so the punch session shares the exact playback resolution).
 */
export function useSourceResolver(): SourceResolver {
  const sourceInfo = useEditorStore((s) => s.sourceInfo);
  return useCallback(
    (id) => {
      const format = sourceInfo[id]?.format as MediaFormat | undefined;
      if (!format) return null;
      return { url: `${API_BASE}/files/${id}/media`, format };
    },
    [sourceInfo],
  );
}

/**
 * Wires the transport UI to the transport store, the editor store, and the Web-Audio engine
 * (Sprint 16, feature 024). Play/Pause/Stop/seek/speed live here so `TransportBar` stays a thin,
 * keyboard-operable view. Playback is blocked while the edit references an unresolved source
 * (FR-025); Stop returns the playhead to the play-start point (clarification Q2).
 */
export function useTransport() {
  const engine = getPlaybackEngine();
  const edl = useEditorStore((s) => s.edl);
  const unresolvedSourceIds = useEditorStore((s) => s.unresolvedSourceIds);

  const status = useTransportStore((s) => s.status);
  const rate = useTransportStore((s) => s.rate);
  const playheadFrames = useTransportStore((s) => s.playheadFrames);
  const setStatus = useTransportStore((s) => s.setStatus);
  const setPlayhead = useTransportStore((s) => s.setPlayhead);
  const seekStore = useTransportStore((s) => s.seek);
  const setRate = useTransportStore((s) => s.setRate);

  const blocked = hasUnresolved(edl, unresolvedSourceIds);

  /** Where the playhead returns to when playback finishes: the selection start, or 0 if none. */
  const homeFrames = useCallback((): number => {
    const sel = useTransportStore.getState().selection;
    return sel ? Math.min(sel.inFrames, sel.outFrames) : 0;
  }, []);

  const resolveSource = useSourceResolver();

  const play = useCallback(() => {
    if (blocked) return;
    if (status === 'paused') {
      engine.resume();
      setStatus('playing');
      return;
    }
    const stops = unresolvedStopFrames(edl, unresolvedSourceIds);
    setStatus('playing');
    void engine.play(
      edl,
      resolveSource,
      { startFrames: playheadFrames, rate, stopAtFrames: stops[0] ?? null },
      {
        onPositionFrames: (frames) => setPlayhead(frames),
        onEnded: () => {
          setStatus('stopped');
          setPlayhead(homeFrames()); // return to the selection start (or 0)
        },
        onError: () => setStatus('stopped'),
      },
    );
  }, [
    blocked,
    status,
    engine,
    edl,
    unresolvedSourceIds,
    resolveSource,
    playheadFrames,
    rate,
    setStatus,
    setPlayhead,
    homeFrames,
  ]);

  /** Play a bounded timeline range [startFrames, endFrames) — used by play-around (FR-015). */
  const playRange = useCallback(
    (startFrames: number, endFrames: number) => {
      if (blocked || endFrames <= startFrames) return;
      seekStore(startFrames);
      setStatus('playing');
      void engine.play(
        edl,
        resolveSource,
        { startFrames, rate, stopAtFrames: endFrames },
        {
          onPositionFrames: (frames) => setPlayhead(frames),
          onEnded: () => {
            setStatus('stopped');
            setPlayhead(homeFrames()); // return to the selection start (or 0)
          },
          onError: () => setStatus('stopped'),
        },
      );
    },
    [blocked, engine, edl, resolveSource, rate, seekStore, setStatus, setPlayhead, homeFrames],
  );

  const pause = useCallback(() => {
    engine.pause();
    setStatus('paused');
  }, [engine, setStatus]);

  const stop = useCallback(() => {
    engine.stop();
    setStatus('stopped');
    // Return the playhead to where playback last started (clarification Q2).
    setPlayhead(useTransportStore.getState().playStartFrames);
  }, [engine, setStatus, setPlayhead]);

  /** Audition the audio at a timeline frame and move the playhead there (drag-to-scrub, FR-009). */
  const scrub = useCallback(
    (frames: number) => {
      setPlayhead(frames);
      void engine.scrub(edl, resolveSource, frames);
    },
    [engine, edl, resolveSource, setPlayhead],
  );

  const seekToStart = useCallback(() => seekStore(0), [seekStore]);
  const seekToEnd = useCallback(() => seekStore(editEndFrames(edl)), [seekStore, edl]);

  const toggleRate = useCallback(() => setRate(rate === 1 ? 2 : 1), [rate, setRate]);

  return useMemo(
    () => ({ status, rate, blocked, play, playRange, scrub, pause, stop, seekToStart, seekToEnd, toggleRate }),
    [status, rate, blocked, play, playRange, scrub, pause, stop, seekToStart, seekToEnd, toggleRate],
  );
}
