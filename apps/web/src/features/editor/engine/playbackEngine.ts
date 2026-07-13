import { type Edl, segmentDbToGain } from './edlModel';
import { scaledFadeTable } from './curves';
import { type ScheduleEntry, buildSchedule, trackOutputGains } from './playbackSchedule';
import { getStretched } from './timeStretch';
import { type DecodedAudio, decodeToChannels } from './waveform';
import { frameLevel } from './liveMeter';
import type { StereoLevel } from './recordingSession';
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
  /**
   * Invoked once with the context-clock anchor `t0` (seconds) at which `startFrames` begins — the
   * punch session derives the in-point's clock time from it to trim the take (spec 030, research §1).
   */
  onStarted?: (t0Seconds: number, startFrames: number) => void;
  /**
   * Run the clock all the way to `stopAtFrames` even past the last scheduled audio (silence at the
   * tail) — a punch over a quiet region still spans its full window (spec 030). Default false.
   */
  runToStopAt?: boolean;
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
  /** Live master-output level (L/R peak, 0..1) — drives the meter bridge while playing (spec 030). */
  levels: () => StereoLevel;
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
  /** Master bus + output analysers — the live meter tap (spec 030). Lanes sum here → destination. */
  let masterGain: GainNode | null = null;
  let analyserL: AnalyserNode | null = null;
  let analyserR: AnalyserNode | null = null;
  let meterBufL: Float32Array | null = null;
  let meterBufR: Float32Array | null = null;
  let scrubNode: AudioBufferSourceNode | null = null;
  let rafHandle: number | null = null;
  let startClock = 0; // context time when playback (relative frame 0) began
  let startFramesAbs = 0; // timeline frame corresponding to relative 0
  let rateAbs: 1 | 2 = 1;
  let sampleRate = 48000;
  let stopAt: number | null = null;
  /**
   * Monotonic play token. `play()` is async (awaits `resume`/decode), so rapid re-triggers (e.g.
   * clicking the play-around buttons repeatedly) can interleave. Each `halt()`/`play()` bumps this;
   * an in-flight `play()` whose token is stale bails after its next await instead of scheduling
   * orphaned sources that would layer on top of the current playback.
   */
  let generation = 0;

  /**
   * The master output bus: every lane sums here → destination, with a stereo splitter + per-channel
   * analysers tapped off it for the live meter bridge (spec 030). Forced to explicit stereo so a
   * mono mix meters on BOTH channels (speakers up-mix), matching what the listener hears.
   */
  const masterBus = (ctx: AudioContext): GainNode => {
    if (masterGain) return masterGain;
    masterGain = ctx.createGain();
    masterGain.channelCount = 2;
    masterGain.channelCountMode = 'explicit';
    masterGain.channelInterpretation = 'speakers';
    const splitter = ctx.createChannelSplitter(2);
    analyserL = ctx.createAnalyser();
    analyserR = ctx.createAnalyser();
    analyserL.fftSize = 1024;
    analyserR.fftSize = 1024;
    masterGain.connect(ctx.destination);
    masterGain.connect(splitter);
    splitter.connect(analyserL, 0);
    splitter.connect(analyserR, 1);
    meterBufL = new Float32Array(analyserL.fftSize);
    meterBufR = new Float32Array(analyserR.fftSize);
    return masterGain;
  };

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

  /** Stop all playback now AND invalidate any in-flight `play()` (bumps the generation token). */
  const halt = (): void => {
    generation += 1;
    clearNodes();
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

  /**
   * Decode + schedule every entry through its lane gain, starting at `t0`. Bails to `null` (having
   * scheduled nothing further) if a newer play()/stop() supersedes this one mid-decode. Returns the
   * latest end time otherwise.
   */
  async function scheduleAll(
    ctx: AudioContext,
    entries: readonly ScheduleEntry[],
    resolve: SourceResolver,
    t0: number,
    superseded: () => boolean,
  ): Promise<number | null> {
    let latestEnd = t0;
    for (const entry of entries) {
      // Respect an unresolved hard-stop: don't schedule anything at/after it (FR-025).
      if (stopAt !== null && startFramesAbs + entry.whenSeconds * sampleRate * rateAbs >= stopAt) continue;
      const decoded = await ensureDecoded(entry.sourceFileId, resolve);
      if (superseded()) return null; // a newer play()/stop() ran during decode — abandon this schedule
      if (!decoded) continue;
      const node = scheduleEntry(ctx, decoded, entry, t0);
      if (!node) continue;
      sources.push(node);
      latestEnd = Math.max(latestEnd, t0 + entry.whenSeconds + entrySeconds(decoded, entry));
    }
    return latestEnd;
  }

  const play: PlaybackEngine['play'] = async (edl, resolve, options, callbacks) => {
    // Stop whatever is playing and claim this generation; a later play()/halt() supersedes us.
    halt();
    const token = generation;
    const superseded = (): boolean => token !== generation;
    try {
      const ctx = (context ??= createContext());
      await ctx.resume?.();
      if (superseded()) return; // a newer play()/stop() ran during resume — don't schedule

      sampleRate = edl.timeline.sampleRate;
      startFramesAbs = Math.max(0, Math.round(options.startFrames));
      rateAbs = options.rate;
      stopAt = options.stopAtFrames ?? null;

      const { entries } = buildSchedule(edl, startFramesAbs, options.rate);
      // One GainNode per lane, set from the track's output level (FR-015); lanes mix at the
      // metered master bus (→ destination), so the meter bridge sees what the listener hears.
      trackGains = new Map();
      for (const [trackIndex, gainValue] of trackOutputGains(edl)) {
        const gain = ctx.createGain();
        gain.gain.value = gainValue;
        gain.connect(masterBus(ctx));
        trackGains.set(trackIndex, gain);
      }
      const t0 = ctx.currentTime + 0.05; // small lead-in so the first node is not late
      startClock = t0;
      options.onStarted?.(t0, startFramesAbs);

      const latestEnd = await scheduleAll(ctx, entries, resolve, t0, superseded);
      if (latestEnd === null || superseded()) return;
      // Optionally run the clock to the hard-stop even past the last audio (trailing silence).
      const endAt =
        options.runToStopAt === true && stopAt !== null
          ? Math.max(latestEnd, t0 + (stopAt - startFramesAbs) / sampleRate / rateAbs)
          : latestEnd;
      tick(callbacks, endAt);
    } catch (error) {
      if (!superseded()) callbacks.onError(error);
    }
  };

  function entrySeconds(decoded: DecodedAudio, entry: ScheduleEntry): number {
    const frames = entry.sourceOutFrames - entry.sourceInFrames;
    // Timeline duration is the source window × the stretch ratio (v6) — identity when unstretched.
    const timelineFrames = entry.stretch === 1 ? frames : Math.round(frames * entry.stretch);
    return timelineFrames / decoded.sampleRate / rateAbs;
  }

  /**
   * Per-segment processing chain (v6, Sprint 21): source → GainNode (level via `segmentDbToGain` —
   * NOT the +6-capped track `dbToGain` — with the linear fade ramps as `AudioParam` automation) →
   * StereoPannerNode (equal-power pan) → lane gain. All fields default to a no-op, in which case the
   * source connects straight to the lane exactly as before v6 (zero-regression path).
   */
  function connectProcessed(
    ctx: AudioContext,
    node: AudioBufferSourceNode,
    entry: ScheduleEntry,
    startAt: number,
    durationSeconds: number,
  ): void {
    const laneTarget: AudioNode = trackGains.get(entry.trackIndex) ?? masterBus(ctx);
    const processed = entry.gainDb !== 0 || entry.pan !== 0 || entry.fadeInSeconds > 0 || entry.fadeOutSeconds > 0;
    if (!processed) {
      node.connect(laneTarget);
      return;
    }
    const level = segmentDbToGain(entry.gainDb);
    const gain = ctx.createGain();
    if (entry.fadeInSeconds > 0) {
      if (entry.fadeInCurve === 'linear') {
        gain.gain.setValueAtTime(0, startAt);
        gain.gain.linearRampToValueAtTime(level, startAt + entry.fadeInSeconds);
      } else {
        // Curved ramp (v7, Sprint 22): one precomputed-table automation event (research §2).
        gain.gain.setValueCurveAtTime(scaledFadeTable(entry.fadeInCurve, 'in', level), startAt, entry.fadeInSeconds);
      }
    } else {
      gain.gain.value = level;
    }
    if (entry.fadeOutSeconds > 0) {
      const fadeOutAt = startAt + durationSeconds - entry.fadeOutSeconds;
      if (entry.fadeOutCurve === 'linear') {
        gain.gain.setValueAtTime(level, fadeOutAt);
        gain.gain.linearRampToValueAtTime(0, startAt + durationSeconds);
      } else {
        gain.gain.setValueCurveAtTime(scaledFadeTable(entry.fadeOutCurve, 'out', level), fadeOutAt, entry.fadeOutSeconds);
      }
    }
    node.connect(gain);
    let head: AudioNode = gain;
    if (entry.pan !== 0 && typeof ctx.createStereoPanner === 'function') {
      const panner = ctx.createStereoPanner();
      panner.pan.value = entry.pan;
      head.connect(panner);
      head = panner;
    }
    head.connect(laneTarget);
  }

  function scheduleEntry(
    ctx: AudioContext,
    decoded: DecodedAudio,
    entry: ScheduleEntry,
    t0: number,
  ): AudioBufferSourceNode | null {
    const invert = entry.polarityInverted && decoded.channels.length >= 2;
    // A stretched entry plays its pre-computed (cached) pitch-preserved buffer — offline WSOLA, so
    // nothing is stretched on the render path (v6, research §1). Offset 0: the buffer IS the window.
    const stretched = entry.stretch !== 1;
    const buffer = stretched
      ? toAudioBuffer(
          ctx,
          {
            channels: getStretched(entry.sourceFileId, entry.sourceInFrames, entry.sourceOutFrames, entry.stretch, decoded.channels),
            sampleRate: decoded.sampleRate,
          },
          invert,
        )
      : toAudioBuffer(ctx, decoded, invert);
    const node = ctx.createBufferSource();
    node.buffer = buffer;
    node.playbackRate.value = rateAbs;
    const startAt = t0 + entry.whenSeconds;
    const duration = entrySeconds(decoded, entry);
    connectProcessed(ctx, node, entry, startAt, duration);
    const offset = stretched ? 0 : entry.sourceInFrames / decoded.sampleRate;
    node.start(startAt, offset, duration * rateAbs); // node-local seconds (playbackRate rescales)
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
      node.connect(masterBus(context)); // scrub grains meter too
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
    stop: () => halt(),
    levels: () => {
      if (!analyserL || !analyserR || !meterBufL || !meterBufR) return { left: 0, right: 0 };
      analyserL.getFloatTimeDomainData(meterBufL as Float32Array<ArrayBuffer>);
      analyserR.getFloatTimeDomainData(meterBufR as Float32Array<ArrayBuffer>);
      return { left: frameLevel([meterBufL]).peak, right: frameLevel([meterBufR]).peak };
    },
    dispose: () => {
      halt();
      void context?.close?.();
      context = null;
      masterGain = null;
      analyserL = null;
      analyserR = null;
      meterBufL = null;
      meterBufR = null;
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
