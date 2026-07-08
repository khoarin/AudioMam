import type { FileEntry } from '@lib/apiClient';

const base = import.meta.env.VITE_API_BASE ?? '/api';

export interface PlaybackCallbacks {
  onPosition(positionMs: number): void;
  onEnded(): void;
  onError(error: unknown): void;
}

export interface PlaybackHandle {
  pause(): void;
  resume(): void;
  stop(): void;
}

/**
 * Starts linear playback of a file's stored original (Sprint 9 US3 — play/pause/resume/stop
 * only, no seeking; the Sprint 16 editor owns transport).
 *
 * - `pcm_wav` / `bwf` → a native `<audio>` element over the Range-capable media endpoint;
 *   browsers play BWF as ordinary WAV and fetch progressively, so large files start fast.
 * - `mpeg1_layer2` → browsers lack reliable MP2 codecs, so the stream is decoded client-side
 *   with `mpg123-decoder` (WASM, chunked — bounded memory) and scheduled into the Web Audio
 *   API. This is the pre-project PoC's proven decode-in-browser approach (research §4).
 */
export function startPlayback(file: FileEntry, callbacks: PlaybackCallbacks): PlaybackHandle {
  if (!file.media) throw new Error('Cannot preview an entry without media.');
  const url = `${base}/files/${file.id}/media`;
  return file.media.format === 'mpeg1_layer2'
    ? startMp2Playback(url, callbacks)
    : startNativePlayback(url, callbacks);
}

function startNativePlayback(url: string, callbacks: PlaybackCallbacks): PlaybackHandle {
  const audio = new Audio(url);
  audio.preload = 'auto';
  audio.ontimeupdate = () => callbacks.onPosition(Math.round(audio.currentTime * 1000));
  audio.onended = () => callbacks.onEnded();
  audio.onerror = () => callbacks.onError(audio.error);
  void audio.play().catch(callbacks.onError);

  return {
    pause: () => audio.pause(),
    resume: () => void audio.play().catch(callbacks.onError),
    stop: () => {
      audio.pause();
      audio.removeAttribute('src');
      audio.load();
    },
  };
}

function startMp2Playback(url: string, callbacks: PlaybackCallbacks): PlaybackHandle {
  let stopped = false;
  let paused = false;
  let context: AudioContext | null = null;
  let scheduledUntil = 0;
  let startedAt = 0;
  let positionTimer: ReturnType<typeof setInterval> | null = null;

  const cleanup = () => {
    stopped = true;
    if (positionTimer) clearInterval(positionTimer);
    void context?.close().catch(() => undefined);
  };

  void (async () => {
    try {
      // Streaming decode: fetch chunks → mpg123 WASM → schedule Float32 PCM into Web Audio.
      const { MPEGDecoderWebWorker } = await import('mpg123-decoder');
      const decoder = new MPEGDecoderWebWorker();
      await decoder.ready;

      const response = await fetch(url, { credentials: 'include' });
      if (!response.ok || !response.body) throw new Error(`media fetch failed (${response.status})`);

      context = new AudioContext();
      startedAt = context.currentTime;
      scheduledUntil = context.currentTime;
      positionTimer = setInterval(() => {
        if (!stopped && !paused && context)
          callbacks.onPosition(Math.round((context.currentTime - startedAt) * 1000));
      }, 250);

      const reader = response.body.getReader();
      while (!stopped) {
        const { done, value } = await reader.read();
        if (done) break;
        const { channelData, samplesDecoded, sampleRate } = await decoder.decode(value);
        if (stopped || samplesDecoded === 0) continue;

        const buffer = context.createBuffer(channelData.length, samplesDecoded, sampleRate);
        channelData.forEach((channel: Float32Array, index: number) =>
          buffer.copyToChannel(channel as Float32Array<ArrayBuffer>, index),
        );
        const source = context.createBufferSource();
        source.buffer = buffer;
        source.connect(context.destination);
        const at = Math.max(scheduledUntil, context.currentTime);
        source.start(at);
        scheduledUntil = at + buffer.duration;
      }
      await decoder.free();

      if (!stopped && context) {
        const remaining = Math.max(0, (scheduledUntil - context.currentTime) * 1000);
        setTimeout(() => {
          if (!stopped) {
            cleanup();
            callbacks.onEnded();
          }
        }, remaining + 100);
      }
    } catch (error) {
      if (!stopped) {
        cleanup();
        callbacks.onError(error);
      }
    }
  })();

  return {
    pause: () => {
      paused = true;
      void context?.suspend();
    },
    resume: () => {
      paused = false;
      void context?.resume();
    },
    stop: cleanup,
  };
}
