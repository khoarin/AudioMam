import { requestInput } from '../platform';
import { mergeChunks, exceedsTakeLimit } from './recorder';
import { frameLevel } from './liveMeter';

/**
 * Unified Web-Audio recording session (spec 028 rework) powering the two-step recorder dialogs.
 * A single input pipeline provides, from one acquired stream:
 *  - **live stereo levels** (L/R peak) for the mic-working indicator and the VU meter — available as
 *    soon as the session is acquired (permission is requested up front, in the setup dialog),
 *  - **capture** with begin / pause / resume / stop (records only while capturing and not paused),
 *  - **playback** of the captured take.
 *
 * DOM-bound glue (verified in the browser); the pure level math (`frameLevel`) and chunk assembly
 * (`mergeChunks`) are unit-tested separately. Consumers mock this module in RTL tests.
 */

export interface StereoLevel {
  /** Peak level of the left channel, 0..1. */
  left: number;
  /** Peak level of the right channel (mirrors left for a mono input), 0..1. */
  right: number;
}

export interface CapturedTake {
  channels: Float32Array[];
  sampleRate: number;
}

export interface RecordingSession {
  readonly sampleRate: number;
  /** Latest input level per channel (peak, 0..1) — updates continuously while acquired. */
  levels: () => StereoLevel;
  /** Begin collecting audio (from idle). */
  beginCapture: () => void;
  /** Pause collection (input still metered). */
  pause: () => void;
  /** Resume collection after a pause. */
  resume: () => void;
  isCapturing: () => boolean;
  isPaused: () => boolean;
  /** Whether any audio has been captured (for enabling Play/Save). */
  hasCapture: () => boolean;
  /** Captured frames so far (for an elapsed-time readout). */
  capturedFrames: () => number;
  /** Stop capturing and return the assembled take. */
  stopCapture: () => CapturedTake;
  /** Play the captured-so-far take; `onEnded` fires when playback finishes. */
  play: (onEnded?: () => void) => void;
  stopPlay: () => void;
  isPlaying: () => boolean;
  /** Release the audio graph and the input stream (idempotent). */
  dispose: () => void;
}

const CAPTURE_BUFFER_FRAMES = 4096;
const ANALYSER_FFT = 1024;

/**
 * Acquire an input device (prompting for permission) and build the session graph. Rejects with an
 * `InputAccessException` if access is refused. `AudioContextCtor` is injectable for tests.
 */
export interface RecordingSessionOptions {
  /**
   * Live-sample tap: invoked with each captured block while recording (drives the scrolling
   * waveform). `playbackTimeSeconds` is the block's `AudioProcessingEvent.playbackTime` on the
   * session's context clock — the punch session trims the take against it (spec 030, research §1).
   */
  onFrame?: (block: Float32Array[], playbackTimeSeconds?: number) => void;
}

/**
 * The third parameter accepts either an `AudioContext` CONSTRUCTOR (the session creates and OWNS
 * its context — the 028 recorder default, closed on dispose) or an existing `AudioContext`
 * INSTANCE (spec 030: the punch session runs capture and reference playback on ONE shared context
 * for a single clock — the session uses it and does NOT close it on dispose).
 */
export async function createRecordingSession(
  deviceId: string | null,
  options: RecordingSessionOptions = {},
  contextOrCtor: typeof AudioContext | AudioContext | undefined = typeof window !== 'undefined' ? window.AudioContext : undefined,
): Promise<RecordingSession> {
  if (!contextOrCtor) throw new Error('Web Audio is unavailable in this environment.');

  const stream = await requestInput(deviceId); // getUserMedia → permission prompt (up front)
  const ownsContext = typeof contextOrCtor === 'function';
  const context = ownsContext ? new (contextOrCtor as typeof AudioContext)() : (contextOrCtor as AudioContext);
  const source = context.createMediaStreamSource(stream);
  const numChannels = Math.max(1, source.channelCount || 1);

  // Metering: split to per-channel analysers so the VU meter shows true L/R.
  const splitter = context.createChannelSplitter(2);
  const analyserL = context.createAnalyser();
  const analyserR = context.createAnalyser();
  analyserL.fftSize = ANALYSER_FFT;
  analyserR.fftSize = ANALYSER_FFT;
  source.connect(splitter);
  splitter.connect(analyserL, 0);
  splitter.connect(analyserR, Math.min(1, numChannels - 1)); // mono → mirror channel 0 to the right
  const bufL = new Float32Array(analyserL.fftSize);
  const bufR = new Float32Array(analyserR.fftSize);

  // Capture: input → gain → scriptProcessor → muted sink (never monitored).
  const gain = context.createGain();
  const capture = context.createScriptProcessor(CAPTURE_BUFFER_FRAMES, numChannels, numChannels);
  const sink = context.createGain();
  sink.gain.value = 0;
  source.connect(gain);
  gain.connect(capture);
  capture.connect(sink);
  sink.connect(context.destination);

  const chunks: Float32Array[][] = [];
  let capturing = false;
  let paused = false;
  let capturedFrames = 0;
  let limitReached = false;
  let disposed = false;

  capture.onaudioprocess = (event) => {
    if (!capturing || paused || limitReached) return;
    const input = event.inputBuffer;
    if (exceedsTakeLimit(capturedFrames + input.length, numChannels)) {
      limitReached = true;
      return;
    }
    const block: Float32Array[] = [];
    for (let ch = 0; ch < input.numberOfChannels; ch += 1) block.push(new Float32Array(input.getChannelData(ch)));
    chunks.push(block);
    capturedFrames += input.length;
    // Live tap for the scrolling waveform (spec 028) + the block's clock time for punch trim (spec 030).
    options.onFrame?.(block, event.playbackTime);
  };

  let playSource: AudioBufferSourceNode | null = null;

  const stopPlay = (): void => {
    if (playSource) {
      try {
        playSource.stop();
      } catch {
        /* already stopped */
      }
      playSource.disconnect();
      playSource = null;
    }
  };

  return {
    sampleRate: context.sampleRate,

    levels() {
      analyserL.getFloatTimeDomainData(bufL);
      analyserR.getFloatTimeDomainData(bufR);
      return { left: frameLevel([bufL]).peak, right: frameLevel([bufR]).peak };
    },

    beginCapture() {
      capturing = true;
      paused = false;
    },
    pause() {
      paused = true;
    },
    resume() {
      paused = false;
    },
    isCapturing: () => capturing,
    isPaused: () => paused,
    hasCapture: () => capturedFrames > 0,
    capturedFrames: () => capturedFrames,

    stopCapture() {
      capturing = false;
      paused = false;
      return { channels: mergeChunks(chunks, numChannels), sampleRate: context.sampleRate };
    },

    play(onEnded) {
      stopPlay();
      const channels = mergeChunks(chunks, numChannels);
      if (channels.length === 0 || channels[0].length === 0) return;
      const buffer = context.createBuffer(channels.length, channels[0].length, context.sampleRate);
      for (let ch = 0; ch < channels.length; ch += 1) buffer.getChannelData(ch).set(channels[ch]);
      const node = context.createBufferSource();
      node.buffer = buffer;
      node.connect(context.destination);
      node.onended = () => {
        node.disconnect();
        if (playSource === node) playSource = null;
        onEnded?.();
      };
      playSource = node;
      node.start();
    },
    stopPlay,
    isPlaying: () => playSource !== null,

    dispose() {
      if (disposed) return; // idempotent: safe to call from an explicit release AND the unmount cleanup
      disposed = true;
      stopPlay();
      capture.onaudioprocess = null;
      capture.disconnect();
      sink.disconnect();
      gain.disconnect();
      splitter.disconnect();
      analyserL.disconnect();
      analyserR.disconnect();
      source.disconnect();
      stream.getTracks().forEach((t) => t.stop());
      // Only close a context we created — a provided shared context belongs to the punch session.
      if (ownsContext) void context.close();
      chunks.length = 0;
    },
  };
}
