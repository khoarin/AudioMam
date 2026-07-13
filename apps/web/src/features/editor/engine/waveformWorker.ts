/// <reference lib="webworker" />
import type { MediaFormat } from '@lib/apiClient';
import { type Peaks, computePeaks } from './waveform';
import { isPhaseInverted } from './phaseAnalysis';

/**
 * Web Worker (Sprint 15, feature 023, T015 / SC-006): decodes a source's bytes and reduces them to
 * waveform peaks entirely off the main thread, so bringing a long file in never freezes the UI. Uses
 * `OfflineAudioContext` (worker-safe) for PCM WAV/BWF and `mpg123-decoder` (WASM) for MPEG-1 Layer II.
 * The peak arrays are transferred (zero-copy) back to the main thread.
 */

interface WorkerRequest {
  id: number;
  url: string;
  format: MediaFormat;
  buckets: number;
}

interface WorkerResponse {
  id: number;
  ok: boolean;
  peaks?: Peaks;
  /** Detected stereo L/R phase inversion (FR-018). */
  phaseInverted?: boolean;
  error?: string;
}

const scope = self as unknown as DedicatedWorkerGlobalScope;

scope.onmessage = async (event: MessageEvent<WorkerRequest>) => {
  const { id, url, format, buckets } = event.data;
  try {
    const response = await fetch(url, { credentials: 'include' });
    if (!response.ok) throw new Error(`media fetch failed (${response.status})`);
    const bytes = await response.arrayBuffer();

    let channels: Float32Array[];
    if (format === 'mpeg1_layer2') {
      const { MPEGDecoder } = await import('mpg123-decoder');
      const decoder = new MPEGDecoder();
      await decoder.ready;
      const decoded = decoder.decode(new Uint8Array(bytes));
      decoder.free();
      channels = decoded.channelData as Float32Array[];
    } else {
      const context = new OfflineAudioContext(1, 1, 44_100);
      const buffer = await context.decodeAudioData(bytes);
      channels = Array.from({ length: buffer.numberOfChannels }, (_, i) => buffer.getChannelData(i));
    }

    const peaks = computePeaks(channels, buckets);
    const phaseInverted = isPhaseInverted(channels);
    const message: WorkerResponse = { id, ok: true, peaks, phaseInverted };
    scope.postMessage(message, [peaks.min.buffer, peaks.max.buffer, peaks.rms.buffer]);
  } catch (error) {
    const message: WorkerResponse = { id, ok: false, error: String(error) };
    scope.postMessage(message);
  }
};
