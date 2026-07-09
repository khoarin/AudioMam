import type { MediaFormat } from '@lib/apiClient';
import { type DecodedAudio, type Peaks, computePeaks, decodeToChannels } from './waveform';

/**
 * Main-thread client for the waveform worker (Sprint 15, feature 023, T015). Prefers computing peaks
 * off the main thread (SC-006) and transparently falls back to a main-thread decode where a module
 * Worker is unavailable (e.g. the test environment) or the worker fails, so callers get peaks either
 * way. The worker is created lazily and reused.
 */

interface Pending {
  resolve: (peaks: Peaks) => void;
  reject: (error: Error) => void;
}

let worker: Worker | null = null;
let sequence = 0;
const pending = new Map<number, Pending>();

function getWorker(): Worker {
  if (typeof Worker === 'undefined') throw new Error('Web Workers are not available.');
  if (!worker) {
    worker = new Worker(new URL('./waveformWorker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (event: MessageEvent<{ id: number; ok: boolean; peaks?: Peaks; error?: string }>) => {
      const { id, ok, peaks, error } = event.data;
      const entry = pending.get(id);
      if (!entry) return;
      pending.delete(id);
      if (ok && peaks) entry.resolve(peaks);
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

/** Safety net for a silent worker (loads but never responds) so peaks always resolve or fall back. */
const WORKER_TIMEOUT_MS = 15_000;

function computePeaksInWorker(url: string, format: MediaFormat, buckets: number): Promise<Peaks> {
  return new Promise<Peaks>((resolve, reject) => {
    const id = ++sequence;
    const timer = setTimeout(() => {
      if (pending.delete(id)) reject(new Error('waveform worker timed out'));
    }, WORKER_TIMEOUT_MS);
    pending.set(id, {
      resolve: (peaks) => {
        clearTimeout(timer);
        resolve(peaks);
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
 * Compute a source's waveform peaks, off the main thread when possible. `decode` is injectable so the
 * bring-in flow can be unit-tested on the main thread without a worker.
 */
export async function computeSourcePeaks(
  url: string,
  format: MediaFormat,
  buckets: number,
  decode?: (url: string, format: MediaFormat) => Promise<DecodedAudio>,
): Promise<Peaks> {
  if (!decode) {
    try {
      return await computePeaksInWorker(url, format, buckets);
    } catch {
      // Fall through to a main-thread decode.
    }
  }
  const { channels } = await (decode ?? decodeToChannels)(url, format);
  return computePeaks(channels, buckets);
}
