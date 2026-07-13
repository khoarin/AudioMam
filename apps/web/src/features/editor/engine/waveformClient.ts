import type { MediaFormat } from '@lib/apiClient';
import { type DecodedAudio, type Peaks, computePeaks, decodeToChannels } from './waveform';
import { isPhaseInverted } from './phaseAnalysis';

/**
 * Main-thread client for the waveform worker (Sprint 15 T015; extended Sprint 16 for phase detection).
 * Prefers computing peaks + stereo phase detection off the main thread (SC-006), and transparently
 * falls back to a main-thread decode where a module Worker is unavailable (e.g. the test environment)
 * or the worker fails, so callers get a result either way. The worker is created lazily and reused.
 */

/** A source's display analysis: waveform peaks and whether its stereo channels are out of phase. */
export interface SourceAnalysis {
  peaks: Peaks;
  phaseInverted: boolean;
}

interface Pending {
  resolve: (result: SourceAnalysis) => void;
  reject: (error: Error) => void;
}

interface WorkerMessage {
  id: number;
  ok: boolean;
  peaks?: Peaks;
  phaseInverted?: boolean;
  error?: string;
}

let worker: Worker | null = null;
let sequence = 0;
const pending = new Map<number, Pending>();

function getWorker(): Worker {
  if (typeof Worker === 'undefined') throw new Error('Web Workers are not available.');
  if (!worker) {
    worker = new Worker(new URL('./waveformWorker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (event: MessageEvent<WorkerMessage>) => {
      const { id, ok, peaks, phaseInverted, error } = event.data;
      const entry = pending.get(id);
      if (!entry) return;
      pending.delete(id);
      if (ok && peaks) entry.resolve({ peaks, phaseInverted: phaseInverted ?? false });
      else entry.reject(new Error(error ?? 'waveform worker failed'));
    };
    // A worker module that fails to load/run never posts a message — reject everything so the caller
    // falls back to the main-thread decode instead of hanging with no waveform.
    worker.onerror = () => rejectAll(new Error('waveform worker error'));
  }
  return worker;
}

function rejectAll(error: Error): void {
  for (const entry of pending.values()) entry.reject(error);
  pending.clear();
  worker?.terminate();
  worker = null;
}

/** Safety net for a silent worker (loads but never responds) so results always resolve or fall back. */
const WORKER_TIMEOUT_MS = 15_000;

function analyzeInWorker(url: string, format: MediaFormat, buckets: number): Promise<SourceAnalysis> {
  return new Promise<SourceAnalysis>((resolve, reject) => {
    const id = ++sequence;
    const timer = setTimeout(() => {
      if (pending.delete(id)) reject(new Error('waveform worker timed out'));
    }, WORKER_TIMEOUT_MS);
    pending.set(id, {
      resolve: (result) => {
        clearTimeout(timer);
        resolve(result);
      },
      reject: (error) => {
        clearTimeout(timer);
        reject(error);
      },
    });
    try {
      getWorker().postMessage({ id, url, format, buckets });
    } catch (error) {
      clearTimeout(timer);
      pending.delete(id);
      reject(error instanceof Error ? error : new Error(String(error)));
    }
  });
}

/**
 * Compute a source's waveform peaks AND stereo phase detection, off the main thread when possible.
 * `decode` is injectable so the bring-in flow can be unit-tested on the main thread without a worker.
 */
export async function computeSourceAnalysis(
  url: string,
  format: MediaFormat,
  buckets: number,
  decode?: (url: string, format: MediaFormat) => Promise<DecodedAudio>,
): Promise<SourceAnalysis> {
  if (!decode) {
    try {
      return await analyzeInWorker(url, format, buckets);
    } catch {
      // Fall through to a main-thread decode.
    }
  }
  const { channels } = await (decode ?? decodeToChannels)(url, format);
  return { peaks: computePeaks(channels, buckets), phaseInverted: isPhaseInverted(channels) };
}

/** Back-compat (Sprint 15): just the peaks. */
export async function computeSourcePeaks(
  url: string,
  format: MediaFormat,
  buckets: number,
  decode?: (url: string, format: MediaFormat) => Promise<DecodedAudio>,
): Promise<Peaks> {
  return (await computeSourceAnalysis(url, format, buckets, decode)).peaks;
}
