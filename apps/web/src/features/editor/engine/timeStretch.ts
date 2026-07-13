/**
 * Offline pitch-preserving time-stretch for the editor (Sprint 21, feature 031, US5 — research §1).
 *
 * `stretchChannels` is a PURE, dependency-free **WSOLA** (waveform-similarity overlap-add) transform
 * over decoded Float32 channels: it changes a source window's duration by `ratio` (0.5…2) while
 * preserving pitch — Hann-windowed frames at a fixed synthesis hop are taken from analysis positions
 * chosen by cross-correlation against the previous frame's natural continuation, then overlap-added.
 * Channels stay correlated (one offset decision, applied to all).
 *
 * Everything runs OFFLINE and is CACHED by `(sourceFileId, in, out, ratio)` — the render thread only
 * ever plays an ordinary pre-computed buffer, so time-stretch adds nothing to the real-time latency
 * budget (Principle V; the quality/latency bar is set by the research §1 spike). No Web Audio here —
 * unit-tested in isolation.
 */

/** Synthesis frame length (samples) — ~43 ms at 48 kHz; shrinks for short windows. */
const FRAME_SAMPLES = 2_048;
/** Max deviation (samples) searched around the nominal analysis position — ~±10 ms at 48 kHz. */
const SEEK_SAMPLES = 512;
/** Below this window length there is no meaningful pitch — fall back to linear resampling. */
const MIN_WSOLA_WINDOW = 256;

/** A Hann window of length `n` (COLA at 50% overlap). */
function hannWindow(n: number): Float32Array {
  const w = new Float32Array(n);
  for (let i = 0; i < n; i++) w[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (n - 1)));
  return w;
}

/** Mix the window down to mono for the correlation search (channels stay correlated). */
function monoMix(channels: readonly Float32Array[], inFrames: number, outFrames: number): Float32Array {
  const len = outFrames - inFrames;
  const mono = new Float32Array(len);
  for (const ch of channels) {
    for (let i = 0; i < len; i++) mono[i] += ch[inFrames + i];
  }
  if (channels.length > 1) {
    for (let i = 0; i < len; i++) mono[i] /= channels.length;
  }
  return mono;
}

/** Plain linear resample (changes pitch) — the fallback for windows too short to carry pitch. */
function linearResample(input: Float32Array, targetLength: number): Float32Array {
  const out = new Float32Array(targetLength);
  if (input.length === 0 || targetLength === 0) return out;
  const step = input.length / targetLength;
  for (let i = 0; i < targetLength; i++) {
    const pos = i * step;
    const i0 = Math.min(input.length - 1, Math.floor(pos));
    const i1 = Math.min(input.length - 1, i0 + 1);
    const frac = pos - i0;
    out[i] = input[i0] * (1 - frac) + input[i1] * frac;
  }
  return out;
}

/** Dot-product similarity of `a[aStart..)` and `b[bStart..)` over `len` samples. */
function similarity(a: Float32Array, aStart: number, b: Float32Array, bStart: number, len: number): number {
  let dot = 0;
  for (let i = 0; i < len; i++) dot += a[aStart + i] * b[bStart + i];
  return dot;
}

/**
 * Stretch the source window `[inFrames, outFrames)` of `channels` to `round(window × ratio)` frames
 * with pitch preserved (WSOLA). `ratio` is used as given (callers clamp to 0.5…2 via the EDL model).
 * Returns one Float32Array per input channel, all exactly the target length.
 */
export function stretchChannels(
  channels: readonly Float32Array[],
  inFrames: number,
  outFrames: number,
  ratio: number,
): Float32Array[] {
  const window = Math.max(0, outFrames - inFrames);
  const target = Math.round(window * ratio);
  const inputs = channels.map((ch) => ch.subarray(inFrames, outFrames));

  if (window === 0 || target === 0) return channels.map(() => new Float32Array(target));
  if (ratio === 1) return inputs.map((ch) => new Float32Array(ch));
  if (window < MIN_WSOLA_WINDOW) return inputs.map((ch) => linearResample(ch, target));

  // Frame geometry: even N ≤ FRAME_SAMPLES that fits the window at 50% overlap.
  const n = Math.min(FRAME_SAMPLES, 2 * Math.floor(window / 4));
  const hop = n / 2; // synthesis hop (COLA at 50%)
  const analysisHop = hop / ratio;
  const seek = Math.min(SEEK_SAMPLES, hop);
  const maxPos = window - n;
  const hann = hannWindow(n);
  const mono = monoMix(channels, inFrames, outFrames);

  const out = channels.map(() => new Float32Array(target));
  const weight = new Float32Array(target);

  let prevPos = 0;
  const frames = Math.max(1, Math.ceil((target - n) / hop) + 1);
  for (let k = 0; k < frames; k++) {
    const synthPos = k * hop;
    let pos: number;
    if (k === 0) {
      pos = 0;
    } else {
      // Search around the nominal analysis position for the offset whose start best continues the
      // previous frame (max similarity with input at prevPos + hop — the natural continuation).
      const nominal = Math.round(k * analysisHop);
      const lo = Math.max(0, Math.min(maxPos, nominal - seek));
      const hi = Math.max(0, Math.min(maxPos, nominal + seek));
      const naturalStart = Math.min(maxPos, prevPos + hop);
      let best = lo;
      let bestScore = Number.NEGATIVE_INFINITY;
      for (let cand = lo; cand <= hi; cand += 4) {
        const score = similarity(mono, cand, mono, naturalStart, hop);
        if (score > bestScore) {
          bestScore = score;
          best = cand;
        }
      }
      pos = best;
    }
    prevPos = pos;

    const copyLen = Math.min(n, target - synthPos);
    for (let c = 0; c < inputs.length; c++) {
      const input = inputs[c];
      const dest = out[c];
      for (let i = 0; i < copyLen; i++) dest[synthPos + i] += input[pos + i] * hann[i];
    }
    for (let i = 0; i < copyLen; i++) weight[synthPos + i] += hann[i];
  }

  // Normalize by the accumulated window weight (edges of the COLA sum are < 1).
  for (const dest of out) {
    for (let i = 0; i < target; i++) {
      if (weight[i] > 1e-4) dest[i] /= weight[i];
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Offline cache — keyed by the exact stretch request; runtime-only, never persisted.
// ---------------------------------------------------------------------------

const cache = new Map<string, Float32Array[]>();

export function stretchCacheKey(sourceFileId: string, inFrames: number, outFrames: number, ratio: number): string {
  return `${sourceFileId}:${inFrames}:${outFrames}:${ratio}`;
}

/** Is the stretched buffer for this exact request already computed? (Drives the pending indicator.) */
export function isStretchCached(sourceFileId: string, inFrames: number, outFrames: number, ratio: number): boolean {
  return cache.has(stretchCacheKey(sourceFileId, inFrames, outFrames, ratio));
}

/**
 * The stretched channels for a request, computing and caching on first use. The compute runs off the
 * audio render path (the engine calls this from its async scheduling step, like decode).
 */
export function getStretched(
  sourceFileId: string,
  inFrames: number,
  outFrames: number,
  ratio: number,
  channels: readonly Float32Array[],
): Float32Array[] {
  const key = stretchCacheKey(sourceFileId, inFrames, outFrames, ratio);
  const cached = cache.get(key);
  if (cached) return cached;
  const stretched = stretchChannels(channels, inFrames, outFrames, ratio);
  cache.set(key, stretched);
  return stretched;
}

/**
 * Pre-compute a stretch OFF the current task (a macrotask later), so the UI can show a pending state
 * and the transport is never blocked by the first playback of a freshly-stretched segment. Resolves
 * true when a buffer is (now) cached; false when no samples were available to compute from.
 */
export async function ensureStretched(
  sourceFileId: string,
  inFrames: number,
  outFrames: number,
  ratio: number,
  getChannels: () => readonly Float32Array[] | null,
): Promise<boolean> {
  if (isStretchCached(sourceFileId, inFrames, outFrames, ratio)) return true;
  await new Promise((resolve) => setTimeout(resolve, 0));
  const channels = getChannels();
  if (!channels) return false;
  getStretched(sourceFileId, inFrames, outFrames, ratio, channels);
  return true;
}

/** Drop every cached stretch (tests / new edit). */
export function clearStretchCache(): void {
  cache.clear();
}
