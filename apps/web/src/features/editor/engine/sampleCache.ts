/**
 * Decoded-samples cache for sample-consuming editor actions (Sprint 21, feature 031).
 *
 * Trim-silence (Sprint 18), normalize (US3), and the time-stretch pre-compute (US5) all need a
 * source's decoded channels SYNCHRONOUSLY (the store actions take a `getSamples` getter). This tiny
 * cache decodes a source once via the shared Sprint-9/15 decode path and hands out the channels;
 * `ensureSamples` is the async warm-up a control invokes before calling the store action. Runtime
 * view state only — never persisted; cleared with the edit. Decode is injectable for tests.
 */

import type { MediaFormat } from '@lib/apiClient';
import { type DecodedAudio, decodeToChannels } from './waveform';

const API_BASE = import.meta.env.VITE_API_BASE ?? '/api';

const cache = new Map<string, DecodedAudio>();
const pending = new Map<string, Promise<DecodedAudio | null>>();

/** Synchronous getter for the store actions (`trimSilenceSelection`/`normalizeSelection`/stretch). */
export function getCachedSamples(sourceFileId: string): { channels: readonly Float32Array[] } | null {
  const decoded = cache.get(sourceFileId);
  return decoded ? { channels: decoded.channels } : null;
}

/**
 * Decode (once) and cache a source's channels. Best-effort: an unresolvable/undecodable source
 * resolves to null and the caller's action simply skips that segment (parity with trim-silence).
 */
export async function ensureSamples(
  sourceFileId: string,
  format: MediaFormat | undefined,
  decode: (url: string, format: MediaFormat) => Promise<DecodedAudio> = decodeToChannels,
): Promise<DecodedAudio | null> {
  const cached = cache.get(sourceFileId);
  if (cached) return cached;
  if (!format) return null;
  const inFlight = pending.get(sourceFileId);
  if (inFlight) return inFlight;
  const task = (async () => {
    try {
      const decoded = await decode(`${API_BASE}/files/${sourceFileId}/media`, format);
      cache.set(sourceFileId, decoded);
      return decoded;
    } catch {
      return null; // leave the segment without samples — the action skips it
    } finally {
      pending.delete(sourceFileId);
    }
  })();
  pending.set(sourceFileId, task);
  return task;
}

/** Drop every cached decode (new/loaded edit). */
export function clearSampleCache(): void {
  cache.clear();
  pending.clear();
}
