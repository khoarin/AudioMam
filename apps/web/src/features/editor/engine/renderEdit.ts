import type { MediaFormat } from '@lib/api';
import { type Edl, type Segment, segmentDbToGain, segmentLength } from './edlModel';
import { scaledFadeTable } from './curves';
import { type ScheduleEntry, buildSchedule, editEndFrames, trackOutputGains } from './playbackSchedule';
import { getStretched } from './timeStretch';
import { type DecodedAudio, decodeToChannels } from './waveform';
import { encodeWav, wavByteLength } from './wavEncoder';
import { MAX_EXPORT_BYTES } from '../exportTypes';

/**
 * Render core for editor export (spec 029, feature 029). Flattens the whole EDL into one 16-bit PCM
 * WAV **master** entirely off the timeline, using an `OfflineAudioContext` that replicates the
 * Sprint-16 playback node graph EXACTLY — so the mixdown is audibly identical to what the transport
 * plays (FR-002): per-segment `AudioBufferSourceNode(offset,duration)` → per-track
 * `GainNode(dbToGain(outputLevelDb))` → destination, with the stereo phase-fix baked by inverting the
 * RIGHT channel, and no master limiter (sum overflow hard-clips at `encodeWav`'s int16 clamp).
 *
 * The pure schedule (`buildSchedule`/`trackOutputGains`) and the size cap are unit-tested here; the
 * actual Web-Audio summation is verified by the quickstart + the Principle-V render spike. Both the
 * `OfflineAudioContext` factory and the decode fn are injectable so this is testable without a device.
 */

/** Resolve a source id to its media URL + format (permission-scoped by the caller). Null ⇒ inaccessible. */
export type SourceResolver = (sourceFileId: string) => { url: string; format: MediaFormat } | null;

/** The edit has nothing to render (no segments). */
export class EmptyEditError extends Error {
  constructor() {
    super('empty-edit');
    this.name = 'EmptyEditError';
  }
}

/** A segment references a source the user cannot read / that is unavailable (FR-010 / FR-007). */
export class UnresolvedSourceError extends Error {
  readonly sourceFileId: string;

  constructor(sourceFileId: string) {
    super('unresolved-source');
    this.name = 'UnresolvedSourceError';
    this.sourceFileId = sourceFileId;
  }
}

/** The flattened master would exceed the 2 GiB media cap (FR-014) — refused before rendering. */
export class ExportTooLargeError extends Error {
  constructor() {
    super('export-too-large');
    this.name = 'ExportTooLargeError';
  }
}

export interface RenderDeps {
  /** Injectable for tests; production creates a real `OfflineAudioContext`. */
  createOfflineContext?: (numChannels: number, length: number, sampleRate: number) => OfflineAudioContext;
  /** Injectable source decode; production fetches + decodes via the shared `decodeToChannels`. */
  decode?: (url: string, format: MediaFormat) => Promise<DecodedAudio>;
}

const defaultCreateOffline = (numChannels: number, length: number, sampleRate: number): OfflineAudioContext =>
  new OfflineAudioContext(numChannels, length, sampleRate);

/** Copy decoded channels into a render buffer, inverting the RIGHT channel when the phase-fix applies. */
function toRenderBuffer(ctx: OfflineAudioContext, decoded: DecodedAudio, invertRight: boolean): AudioBuffer {
  const frames = decoded.channels[0]?.length ?? 1;
  const buffer = ctx.createBuffer(decoded.channels.length, frames, decoded.sampleRate);
  decoded.channels.forEach((data, i) => {
    if (invertRight && i === 1) {
      const flipped = new Float32Array(data.length);
      for (let j = 0; j < data.length; j += 1) flipped[j] = -data[j];
      buffer.copyToChannel(flipped as Float32Array<ArrayBuffer>, i);
    } else {
      buffer.copyToChannel(data as Float32Array<ArrayBuffer>, i);
    }
  });
  return buffer;
}

/**
 * Schedule one entry into the offline graph, mirroring the transport's v6 processing (FR-011): a
 * stretched entry renders its pre-computed pitch-preserved buffer at the TIMELINE duration (offset
 * 0 — the stretched buffer IS the window), then routes through the per-segment gain/fade/pan chain.
 */
function scheduleRenderEntry(
  ctx: OfflineAudioContext,
  entry: ScheduleEntry,
  d: DecodedAudio,
  laneTarget: AudioNode,
): void {
  const invert = entry.polarityInverted && d.channels.length >= 2;
  const stretched = entry.stretch !== 1;
  const buffer = stretched
    ? toRenderBuffer(
        ctx,
        { channels: getStretched(entry.sourceFileId, entry.sourceInFrames, entry.sourceOutFrames, entry.stretch, d.channels), sampleRate: d.sampleRate },
        invert,
      )
    : toRenderBuffer(ctx, d, invert);
  const node = ctx.createBufferSource();
  node.buffer = buffer;
  const windowFrames = entry.sourceOutFrames - entry.sourceInFrames;
  const duration = (stretched ? Math.round(windowFrames * entry.stretch) : windowFrames) / d.sampleRate;
  connectProcessed(ctx, node, entry, laneTarget, duration);
  node.start(entry.whenSeconds, stretched ? 0 : entry.sourceInFrames / d.sampleRate, duration);
}

/**
 * Per-segment processing chain, identical in shape to the transport's (playbackEngine, v6): source →
 * GainNode (level via `segmentDbToGain` — NOT the +6-capped track `dbToGain` — with linear fade
 * ramps) → StereoPannerNode → lane gain. All-default entries connect straight to the lane, so an
 * unprocessed edit renders the exact pre-v6 graph (byte-identical master — regression guard).
 */
function connectProcessed(
  ctx: OfflineAudioContext,
  node: AudioBufferSourceNode,
  entry: ScheduleEntry,
  laneTarget: AudioNode,
  durationSeconds: number,
): void {
  const processed = entry.gainDb !== 0 || entry.pan !== 0 || entry.fadeInSeconds > 0 || entry.fadeOutSeconds > 0;
  if (!processed) {
    node.connect(laneTarget);
    return;
  }
  const level = segmentDbToGain(entry.gainDb);
  const gain = ctx.createGain();
  const startAt = entry.whenSeconds;
  if (entry.fadeInSeconds > 0) {
    if (entry.fadeInCurve === 'linear') {
      gain.gain.setValueAtTime(0, startAt);
      gain.gain.linearRampToValueAtTime(level, startAt + entry.fadeInSeconds);
    } else {
      // Curved ramp (v7, Sprint 22) — identical tables to the transport (playbackEngine), so a
      // rendered master keeps the export ≡ playback guarantee for crossfades/curved fades.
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

/**
 * Shared render core (Sprint 22, T006): flatten a SPAN of the edit — `startFrames` for
 * `lengthFrames` — into a PCM WAV. `renderEditToWav` (whole edit), `renderRange` (time-range
 * mixdown), and `renderSegment` (solo segment) all delegate here, so every path shares the
 * schedule-driven graph, the channel-layout rules, and the 2 GiB cap. Entries starting inside the
 * span are trimmed by `buildSchedule`; the offline context's fixed length clips anything past the
 * span end (what plays over the span is exactly what is rendered).
 */
async function renderSpanToWav(
  edl: Edl,
  resolve: SourceResolver,
  startFrames: number,
  lengthFrames: number,
  deps: RenderDeps = {},
): Promise<Uint8Array> {
  const createOffline = deps.createOfflineContext ?? defaultCreateOffline;
  const decode = deps.decode ?? decodeToChannels;
  const sampleRate = edl.timeline.sampleRate;

  const { entries: allEntries } = buildSchedule(edl, startFrames);
  // Entries at/after the span end can never sound within it — skip them entirely.
  const lengthSeconds = lengthFrames / sampleRate;
  const entries = allEntries.filter((e) => e.whenSeconds < lengthSeconds);
  if (lengthFrames <= 0 || entries.length === 0) throw new EmptyEditError();

  // Coarse cap: refuse up front (before any fetch/decode) when even a mono master exceeds 2 GiB (FR-014).
  if (wavByteLength(lengthFrames, 1) > MAX_EXPORT_BYTES) throw new ExportTooLargeError();

  // Resolve + decode each unique source once; refuse if any is inaccessible (FR-010).
  const decoded = new Map<string, DecodedAudio>();
  for (const id of new Set(entries.map((e) => e.sourceFileId))) {
    const src = resolve(id);
    if (!src) throw new UnresolvedSourceError(id);
    decoded.set(id, await decode(src.url, src.format));
  }

  // Channel layout: stereo iff any source is stereo or any segment carries a phase-fix, else mono (FR-013).
  const anyStereo = [...decoded.values()].some((d) => d.channels.length >= 2);
  const anyPhaseFix = entries.some((e) => e.polarityInverted);
  const numChannels = anyStereo || anyPhaseFix ? 2 : 1;

  // Precise cap once the real channel count is known (still before rendering).
  if (wavByteLength(lengthFrames, numChannels) > MAX_EXPORT_BYTES) throw new ExportTooLargeError();

  const ctx = createOffline(numChannels, lengthFrames, sampleRate);

  // One GainNode per lane at its output level → destination (lanes sum at the destination; no master gain).
  const trackGain = new Map<number, GainNode>();
  for (const [index, value] of trackOutputGains(edl)) {
    const gain = ctx.createGain();
    gain.gain.value = value;
    gain.connect(ctx.destination);
    trackGain.set(index, gain);
  }

  for (const entry of entries) {
    const d = decoded.get(entry.sourceFileId);
    if (!d) continue;
    scheduleRenderEntry(ctx, entry, d, trackGain.get(entry.trackIndex) ?? ctx.destination);
  }

  const rendered = await ctx.startRendering();
  const channels: Float32Array[] = [];
  for (let i = 0; i < rendered.numberOfChannels; i += 1) channels.push(new Float32Array(rendered.getChannelData(i)));
  return encodeWav(channels, sampleRate);
}

/**
 * Render `edl` to a PCM WAV master. Rejects with {@link EmptyEditError} (no segments),
 * {@link UnresolvedSourceError} (a source can't be resolved), or {@link ExportTooLargeError}
 * (> 2 GiB) — each before any rendering side effect.
 */
export async function renderEditToWav(edl: Edl, resolve: SourceResolver, deps: RenderDeps = {}): Promise<Uint8Array> {
  // Span is frame 0 → end of the last segment (leading/inter-segment silence included, FR-002).
  return renderSpanToWav(edl, resolve, 0, editEndFrames(edl), deps);
}

export interface RenderRangeOptions {
  /** Span start on the timeline, in project frames (inclusive). */
  readonly startFrames: number;
  /** Span end on the timeline, in project frames (exclusive); the file is frame-exactly end − start. */
  readonly endFrames: number;
  /** Include only these segment ids (US2's merge render); absent ⇒ everything audible in the span. */
  readonly segmentIds?: readonly string[];
}

/**
 * Render a TIME-RANGE of the edit as an all-tracks mixdown (Sprint 22 US3, clarification Q9):
 * everything audible in the span — every track, per-track levels applied, gaps silent — exactly
 * what playback of the range sounds like. With `segmentIds`, only the listed segments contribute
 * (the US2 merge bounce). Rejects like {@link renderEditToWav}; an empty/inverted range or a span
 * with nothing audible rejects with {@link EmptyEditError}.
 */
export async function renderRange(
  edl: Edl,
  resolve: SourceResolver,
  options: RenderRangeOptions,
  deps: RenderDeps = {},
): Promise<Uint8Array> {
  const start = Math.max(0, Math.round(options.startFrames));
  const end = Math.round(options.endFrames);
  const sub = options.segmentIds ? filterToSegments(edl, new Set(options.segmentIds)) : edl;
  return renderSpanToWav(sub, resolve, start, end - start, deps);
}

/**
 * Render ONE segment solo (Sprint 22 US3): exactly its timeline span, with its own v6 processing
 * (gain/pan/fades/stretch) and its lane's output level applied — but WITHOUT any neighbour-facing
 * crossfade ramp (data-model §3: a boundary crossfade belongs to the join, not the segment).
 * Rejects with {@link EmptyEditError} when the segment does not exist.
 */
export async function renderSegment(
  edl: Edl,
  resolve: SourceResolver,
  trackIndex: number,
  segmentId: string,
  deps: RenderDeps = {},
): Promise<Uint8Array> {
  const track = edl.tracks.find((t) => t.index === trackIndex);
  const seg = track?.segments.find((s) => s.id === segmentId);
  if (!track || !seg) throw new EmptyEditError();
  const solo = { ...seg } as Record<string, unknown>;
  delete solo.crossfadeCurve;
  const soloEdl: Edl = { ...edl, tracks: [{ ...track, segments: [solo as unknown as Segment] }] };
  return renderSpanToWav(soloEdl, resolve, seg.positionFrames, segmentLength(seg), deps);
}

/** A copy of the edit keeping only the listed segment ids (track levels intact) — the merge filter. */
function filterToSegments(edl: Edl, ids: ReadonlySet<string>): Edl {
  return {
    ...edl,
    tracks: edl.tracks.map((t) => ({ ...t, segments: t.segments.filter((s) => ids.has(s.id)) })),
  };
}
