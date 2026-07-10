import type { Edl } from './edlModel';
import { type ScheduleEntry, buildSchedule, trackOutputGains } from './playbackSchedule';
import { type DecodedAudio, decodeToChannels } from './waveform';
import type { MediaFormat } from '@lib/apiClient';

/**
 * Web-Audio playback glue for the editor (Sprint 16, feature 024).
 *
 * The only side-effecting module in the transport stack: it decodes + caches an `AudioBuffer` per
 * source (reusing the Sprint-9/15 decode path), schedules an `AudioBufferSourceNode` per segment
 * from the PURE schedule (`playbackSchedule.ts`), and drives a playhead clock from
 * `AudioContext.currentTime` via `requestAnimationFrame`. It is NOT unit-tested (needs an audio
 * device); it is verified by the perf spike (T035) and the manual quickstart, and is injectable so
 * component tests can mock it (research §2/§9). All timing comes from the pure schedule; this file
 * only wires nodes and the clock.
 */

/** How the engine locates a source's bytes + format (supplied by the caller from the editor store). */
export type SourceResolver = (sourceFileId: string) => { url: string; format: MediaFormat } | null;

export interface PlaybackCallbacks {
  onPositionFrames: (frames: number) => void;
  onEnded: () => void;
  onError: (error: unknown) => void;
}

export interface PlayOptions {
  startFrames: number;
  rate: 1 | 2;
  /** Timeline frame at which to hard-stop (e.g. an unresolved segment) — FR-025. */
  stopAtFrames?: number | null;
}

export interface EngineDeps {
  createContext?: () => AudioContext;
  decode?: (url: string, format: MediaFormat) => Promise<DecodedAudio>;
  now?: () => number;
  raf?: (cb: () => void) => number;
  cancelRaf?: (handle: number) => void;
}

function defaultContext(): AudioContext {
  const Ctor: typeof AudioContext =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  return new Ctor();
}

/** Copy channels into an AudioBuffer, inverting the RIGHT channel when the phase fix is applied. */
function toAudioBuffer(context: AudioContext, decoded: DecodedAudio, invertRight: boolean): AudioBuffer {
  const { channels, sampleRate } = decoded;
  const buffer = context.createBuffer(channels.length, channels[0]?.length ?? 1, sampleRate);
  channels.forEach((data, i) => {
    if (invertRight && i === 1) {
      const flipped = new Float32Array(data.length);
      for (let j = 0; j < data.length; j++) flipped[j] = -data[j];
      buffer.copyToChannel(flipped as Float32Array<ArrayBuffer>, i);
    } else {
      buffer.copyToChannel(data as Float32Array<ArrayBuffer>, i);
    }
  });
  return buffer;
}

export interface PlaybackEngine {
  play: (edl: Edl, resolve: SourceResolver, options: PlayOptions, callbacks: PlaybackCallbacks) => Promise<void>;
  /** Audition a short grain at a timeline frame — used by drag-to-scrub (FR-009). Best-effort. */
  scrub: (edl: Edl, resolve: SourceResolver, frames: number) => Promise<void>;
  pause: () => void;
  resume: () => void;
  stop: () => void;
  dispose: () => void;
}

/** Length of the audible grain played per scrub step (seconds). */
const SCRUB_GRAIN_SECONDS = 0.09;

export function createPlaybackEngine(deps: EngineDeps = {}): PlaybackEngine {
  const createContext = deps.createContext ?? defaultContext;
  const decode = deps.decode ?? decodeToChannels;
  const now = deps.now ?? (() => (context ? context.currentTime : 0));
  const raf = deps.raf ?? ((cb) => requestAnimationFrame(cb));
  const cancelRaf = deps.cancelRaf ?? ((h) => cancelAnimationFrame(h));

  let context: AudioContext | null = null;
  const decodedCache = new Map<string, DecodedAudio>();
  let sources: AudioBufferSourceNode[] = [];
  /** One GainNode per track (from `outputLevelDb`) so lanes mix at the destination at their set level. */
  let trackGains = new Map<number, GainNode>();
  let scrubNode: AudioBufferSourceNode | null = null;
  let rafHandle: number | null = null;
  let startClock = 0; // context time when playback (relative frame 0) began
  let startFramesAbs = 0; // timeline frame corresponding to relative 0
  let rateAbs: 1 | 2 = 1;
  let sampleRate = 48000;
  let stopAt: number | null = null;

  const clearNodes = (): void => {
    for (const node of sources) {
      try {
        node.onended = null;
        node.stop();
      } catch {
        /* already stopped */
      }
    }
    sources = [];
    for (const gain of trackGains.values()) {
      try {
        gain.disconnect();
      } catch {
        /* already disconnected */
      }
    }
    trackGains = new Map();
    if (rafHandle !== null) {
      cancelRaf(rafHandle);
      rafHandle = null;
    }
  };

  async function ensureDecoded(sourceFileId: string, resolve: SourceResolver): Promise<DecodedAudio | null> {
    const cached = decodedCache.get(sourceFileId);
    if (cached) return cached;
    const ref = resolve(sourceFileId);
    if (!ref) return null;
    const decoded = await decode(ref.url, ref.format);
    decodedCache.set(sourceFileId, decoded);
    return decoded;
  }

  const play: PlaybackEngine['play'] = async (edl, resolve, options, callbacks) => {
    try {
      stop();
      context ??= createContext();
      await context.resume?.();

      sampleRate = edl.timeline.sampleRate;
      startFramesAbs = Math.max(0, Math.round(options.startFrames));
      rateAbs = options.rate;
      stopAt = options.stopAtFrames ?? null;

      const { entries } = buildSchedule(edl, startFramesAbs, options.rate);
      // One GainNode per lane, set from the track's output level (FR-015); lanes mix at the destination.
      trackGains = new Map();
      for (const [trackIndex, gainValue] of trackOutputGains(edl)) {
        const gain = context.createGain();
        gain.gain.value = gainValue;
        gain.connect(context.destination);
        trackGains.set(trackIndex, gain);
      }
      const t0 = context.currentTime + 0.05; // small lead-in so the first node is not late
      startClock = t0;

      let latestEnd = t0;
      for (const entry of entries) {
        // Respect an unresolved hard-stop: don't schedule anything at/after it (FR-025).
        if (stopAt !== null && startFramesAbs + entry.whenSeconds * sampleRate * rateAbs >= stopAt) continue;
        const decoded = await ensureDecoded(entry.sourceFileId, resolve);
        if (!decoded) continue;
        const node = scheduleEntry(context, decoded, entry, t0);
        if (node) {
          sources.push(node);
          const endAt = t0 + entry.whenSeconds + entrySeconds(decoded, entry);
          if (endAt > latestEnd) latestEnd = endAt;
        }
      }

      tick(callbacks, latestEnd);
    } catch (error) {
      callbacks.onError(error);
    }
  };

  function entrySeconds(decoded: DecodedAudio, entry: ScheduleEntry): number {
    const frames = entry.sourceOutFrames - entry.sourceInFrames;
    return frames / decoded.sampleRate / rateAbs;
  }

  function scheduleEntry(
    ctx: AudioContext,
    decoded: DecodedAudio,
    entry: ScheduleEntry,
    t0: number,
  ): AudioBufferSourceNode | null {
    const buffer = toAudioBuffer(ctx, decoded, entry.polarityInverted && decoded.channels.length >= 2);
    const node = ctx.createBufferSource();
    node.buffer = buffer;
    node.playbackRate.value = rateAbs;
    node.connect(trackGains.get(entry.trackIndex) ?? ctx.destination);
    const offset = entry.sourceInFrames / decoded.sampleRate;
    const duration = (entry.sourceOutFrames - entry.sourceInFrames) / decoded.sampleRate;
    node.start(t0 + entry.whenSeconds, offset, duration);
    return node;
  }

  function tick(callbacks: PlaybackCallbacks, endAt: number): void {
    const step = (): void => {
      if (!context) return;
      const elapsed = Math.max(0, now() - startClock);
      const frames = startFramesAbs + elapsed * rateAbs * sampleRate;
      if (stopAt !== null && frames >= stopAt) {
        callbacks.onPositionFrames(stopAt);
        clearNodes();
        callbacks.onEnded();
        return;
      }
      callbacks.onPositionFrames(frames);
      if (now() >= endAt) {
        clearNodes();
        callbacks.onEnded();
        return;
      }
      rafHandle = raf(step);
    };
    rafHandle = raf(step);
  }

  /** Play a short grain of whatever segment sits under `frames`, following the scrub pointer. */
  const scrub: PlaybackEngine['scrub'] = async (edl, resolve, frames) => {
    try {
      context ??= createContext();
      const { entries } = buildSchedule(edl, Math.max(0, Math.round(frames)), 1);
      const entry = entries.find((e) => e.whenSeconds === 0);
      if (!entry) return; // a gap → nothing to audition
      const decoded = await ensureDecoded(entry.sourceFileId, resolve);
      if (!decoded) return;
      try {
        scrubNode?.stop();
      } catch {
        /* already stopped */
      }
      const buffer = toAudioBuffer(context, decoded, entry.polarityInverted && decoded.channels.length >= 2);
      const node = context.createBufferSource();
      node.buffer = buffer;
      node.connect(context.destination);
      node.start(0, entry.sourceInFrames / decoded.sampleRate, SCRUB_GRAIN_SECONDS);
      scrubNode = node;
    } catch {
      /* best-effort audition — never throw into the pointer handler */
    }
  };

  return {
    play,
    scrub,
    pause: () => void context?.suspend?.(),
    resume: () => void context?.resume?.(),
    stop: () => clearNodes(),
    dispose: () => {
      clearNodes();
      void context?.close?.();
      context = null;
      decodedCache.clear();
    },
  };
}

let singleton: PlaybackEngine | null = null;

/** Shared engine instance for the live editor (component tests inject their own via createPlaybackEngine). */
export function getPlaybackEngine(): PlaybackEngine {
  singleton ??= createPlaybackEngine();
  return singleton;
}
