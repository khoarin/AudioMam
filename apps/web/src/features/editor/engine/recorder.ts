import { requestInput } from '../platform';
import { dbToGain } from './edlModel';
import { wavByteLength } from './wavEncoder';

/** Max size of a single recorded take — the same 2 GiB media limit as import (Sprint 9, FR-004). */
export const MAX_TAKE_BYTES = 2 * 1024 * 1024 * 1024;

/**
 * Record-offset compensation (Sprint 19, FR-008 / T032): the round-trip (input + output) latency a
 * captured take lags the timeline by, so an overdub is shifted **earlier** by this much to align with
 * the reference it was performed against (the classic DAW record offset).
 *
 * **Set by the Principle V latency spike (T001, `specs/027-editor-recording/spike-latency.md`).**
 * Until measured it is **0** (no-op) — a solo take is unaffected and an overdub is un-compensated.
 * Change this to the spike's median round-trip; it is converted to frames at the capture sample rate.
 */
export const RECORD_COMPENSATION_SECONDS = 0;

/** The record-offset in sample frames at a given rate (pure; unit-tested). */
export function recordCompensationFrames(sampleRate: number, seconds: number = RECORD_COMPENSATION_SECONDS): number {
  return Math.max(0, Math.round(seconds * sampleRate));
}

/** True if a take of `frames` × `numChannels` would exceed the take size limit (pure; unit-tested). */
export function exceedsTakeLimit(frames: number, numChannels: number, maxBytes: number = MAX_TAKE_BYTES): boolean {
  return wavByteLength(frames, numChannels) > maxBytes;
}

/**
 * Audio-capture glue for recording (Sprint 19, feature 027). Bridges the Web Audio input to the
 * pure `wavEncoder`: `getUserMedia` → input `GainNode` (per-track input level, FR-010) → a capture
 * node collecting Float32 chunks. On stop it returns contiguous per-channel buffers the store encodes
 * to PCM WAV and persists. Overdub monitoring (existing tracks playing in sync) is driven by the
 * untouched Sprint-16 engine by the caller; the input is NEVER routed to the destination (no live
 * monitor, FR-007).
 *
 * The chunk-assembly math (`mergeChunks`) is pure and unit-tested; the Web-Audio node wiring in
 * `createRecorder` is DOM-bound and validated in the browser (T001 spike). The first cut uses a
 * `ScriptProcessorNode` capture; the glitch-free `AudioWorkletNode` upgrade is part of that spike
 * (Principle V, research §1) — the `Recorder` interface is unchanged by the swap.
 */

export interface RecordedAudio {
  /** One contiguous Float32Array per channel (channel count follows the input device). */
  channels: Float32Array[];
  sampleRate: number;
}

export interface RecorderOptions {
  /** Specific input device, or null/undefined for the browser/OS default (FR-019). */
  deviceId?: string | null;
  /** Per-track input level in dB applied to the captured signal (Sprint 17 default, FR-010). */
  inputLevelDb?: number;
  /** Invoked once when the take reaches the 2 GiB size limit; capture stops cleanly (FR-004 edge). */
  onLimit?: () => void;
  /**
   * Live-sample tap (spec 028): invoked once per captured block with a copy of that block's per-channel
   * Float32 data and the capture sample rate. Drives the dialog's live meter + scrolling waveform
   * (FR-007/019). Optional — omit for a headless capture.
   */
  onFrame?: (block: Float32Array[], sampleRate: number) => void;
}

export interface Recorder {
  /** Acquire the input and begin capturing. Rejects (InputAccessException) if access is refused. */
  start(): Promise<void>;
  /** Stop capturing and return the assembled channel buffers. */
  stop(): Promise<RecordedAudio>;
  /** Release the audio graph and the input stream (idempotent). */
  dispose(): void;
}

/**
 * Concatenate per-channel captured chunks into contiguous channel buffers (pure; unit-tested).
 * `chunks[i][c]` is the i-th captured block's channel c. Returns one Float32Array per channel.
 */
export function mergeChunks(chunks: readonly (readonly Float32Array[])[], numChannels: number): Float32Array[] {
  const out: Float32Array[] = [];
  for (let ch = 0; ch < numChannels; ch += 1) {
    let total = 0;
    for (const block of chunks) total += block[ch]?.length ?? 0;
    const merged = new Float32Array(total);
    let offset = 0;
    for (const block of chunks) {
      const part = block[ch];
      if (part) {
        merged.set(part, offset);
        offset += part.length;
      }
    }
    out[ch] = merged;
  }
  return out;
}

const CAPTURE_BUFFER_FRAMES = 4096;

/**
 * Create a Web-Audio recorder. DOM-bound — verified in the browser (T001). `AudioContextCtor` is
 * injectable so a headless test can substitute a fake; production uses `window.AudioContext`.
 */
export function createRecorder(
  options: RecorderOptions = {},
  AudioContextCtor: typeof AudioContext | undefined = typeof window !== 'undefined' ? window.AudioContext : undefined,
): Recorder {
  if (!AudioContextCtor) throw new Error('Web Audio is unavailable in this environment.');

  let context: AudioContext | null = null;
  let stream: MediaStream | null = null;
  let capture: ScriptProcessorNode | null = null;
  let source: MediaStreamAudioSourceNode | null = null;
  let gain: GainNode | null = null;
  let sink: GainNode | null = null;
  const chunks: Float32Array[][] = [];
  let numChannels = 1;
  let capturedFrames = 0;
  let limitReached = false;

  return {
    async start() {
      stream = await requestInput(options.deviceId);
      context = new AudioContextCtor();
      source = context.createMediaStreamSource(stream);
      numChannels = Math.max(1, source.channelCount || 1);

      gain = context.createGain();
      gain.gain.value = dbToGain(options.inputLevelDb ?? 0);

      capture = context.createScriptProcessor(CAPTURE_BUFFER_FRAMES, numChannels, numChannels);
      capture.onaudioprocess = (event) => {
        if (limitReached) return;
        const input = event.inputBuffer;
        // Stop cleanly at the 2 GiB limit, keeping everything captured so far (FR-004 edge).
        if (exceedsTakeLimit(capturedFrames + input.length, numChannels)) {
          limitReached = true;
          capture?.disconnect();
          options.onLimit?.();
          return;
        }
        const block: Float32Array[] = [];
        for (let ch = 0; ch < input.numberOfChannels; ch += 1) block.push(new Float32Array(input.getChannelData(ch)));
        chunks.push(block);
        capturedFrames += input.length;
        // Live tap for the dialog's meter + scrolling waveform (spec 028); a copy, so the buffer is safe.
        options.onFrame?.(block, context?.sampleRate ?? 48_000);
      };

      // input → gain → capture → muted sink → destination. The sink is zero-gain so the live input
      // is NOT monitored (FR-007); the ScriptProcessor still needs a path to the destination to fire.
      sink = context.createGain();
      sink.gain.value = 0;
      source.connect(gain);
      gain.connect(capture);
      capture.connect(sink);
      sink.connect(context.destination);
    },

    async stop() {
      const sampleRate = context?.sampleRate ?? 48_000;
      capture?.disconnect();
      const channels = mergeChunks(chunks, numChannels);
      return { channels, sampleRate };
    },

    dispose() {
      capture?.disconnect();
      sink?.disconnect();
      gain?.disconnect();
      source?.disconnect();
      stream?.getTracks().forEach((t) => t.stop());
      void context?.close();
      context = null;
      stream = null;
      capture = null;
      source = null;
      gain = null;
      sink = null;
      chunks.length = 0;
    },
  };
}
