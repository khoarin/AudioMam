import { describe, expect, it } from 'vitest';
import { EDL_VERSION, parse, serialize, type Segment } from '@features/editor/engine/edlModel';
import { edlDocumentSchema } from '@features/editor/editorSchemas';

/**
 * Sprint 22 (T002) — envelope v7 round-trip: v7 adds four optional per-segment fields
 * (`crossfadeCurve`, `fadeInCurve`, `fadeOutCurve`, `sourceKind`) and nothing else at the envelope
 * level (contract edl-envelope-v7). A stored v1–v6 edit upgrades to v7 with the fields absent; a v7
 * document round-trips identically; a `crossfadeCurve` whose overlap is ZERO is legal-but-inert and
 * canonicalized away on serialize. Zod mirrors the engine (versions 1..7, enum-typed fields).
 */

const seg = (over: Partial<Segment> = {}): Record<string, unknown> => ({
  id: 's1',
  sourceFileId: 'f',
  sourceInFrames: 0,
  sourceOutFrames: 48_000,
  positionFrames: 0,
  ...over,
});

const doc = (version: number, segments: Array<Record<string, unknown>>): Record<string, unknown> => ({
  version,
  timeline: { sampleRate: 48_000 },
  tracks: [{ id: 't', index: 0, segments }],
});

describe('envelope v7 round-trip (T002)', () => {
  it('EDL_VERSION is 7', () => {
    expect(EDL_VERSION).toBe(7);
  });

  it('a v7 document with curve/sourceKind fields round-trips identically (parse ∘ serialize = id)', () => {
    const stored = doc(7, [
      seg({ fadeInFrames: 4_800, fadeInCurve: 'sinusoidal', fadeOutFrames: 9_600, fadeOutCurve: 'logarithmic' }),
      seg({ id: 's2', positionFrames: 48_000, sourceKind: 'asset' }),
    ]);
    const parsed = parse(JSON.stringify(stored));
    expect(parsed.version).toBe(7);
    expect(parsed.tracks[0].segments[0].fadeInCurve).toBe('sinusoidal');
    expect(parsed.tracks[0].segments[0].fadeOutCurve).toBe('logarithmic');
    expect(parsed.tracks[0].segments[1].sourceKind).toBe('asset');
    expect(parse(serialize(parsed))).toEqual(parsed);
  });

  it('v1–v6 stored documents upgrade to v7 with the new fields absent (defaults)', () => {
    for (const version of [1, 2, 3, 4, 5, 6]) {
      const upgraded = parse(JSON.stringify(doc(version, [seg()])));
      expect(upgraded.version).toBe(7);
      const s = upgraded.tracks[0].segments[0];
      expect(s.crossfadeCurve).toBeUndefined(); // no crossfade
      expect(s.fadeInCurve).toBeUndefined(); // linear
      expect(s.fadeOutCurve).toBeUndefined(); // linear
      expect(s.sourceKind).toBeUndefined(); // catalog file
    }
  });

  it('a crossfadeCurve with zero overlap is tolerated on parse and canonicalized away on serialize', () => {
    // s2 exactly abuts s1 (no overlap) yet carries a curve — legal, inert, dropped when persisted.
    const stored = doc(7, [seg(), seg({ id: 's2', positionFrames: 48_000, crossfadeCurve: 'sinusoidal' })]);
    const parsed = parse(JSON.stringify(stored));
    expect(parsed.tracks[0].segments.find((s) => s.id === 's2')?.crossfadeCurve).toBe('sinusoidal');
    const reparsed = parse(serialize(parsed));
    expect(reparsed.tracks[0].segments.find((s) => s.id === 's2')?.crossfadeCurve).toBeUndefined();
  });

  it('Zod accepts stored v1–v7 versions; v8 is rejected', () => {
    for (const version of [1, 2, 3, 4, 5, 6, 7]) {
      expect(() => edlDocumentSchema.parse(doc(version, []))).not.toThrow();
    }
    expect(() => edlDocumentSchema.parse(doc(8, []))).toThrow();
  });

  it('Zod accepts the four new enum-typed fields and rejects invalid values', () => {
    expect(() =>
      edlDocumentSchema.parse(
        doc(7, [seg({ crossfadeCurve: 'logarithmic', fadeInCurve: 'sinusoidal', fadeOutCurve: 'linear', sourceKind: 'asset' })]),
      ),
    ).not.toThrow();
    expect(() => edlDocumentSchema.parse(doc(7, [seg({ fadeInCurve: 'smooth' })]))).toThrow();
    expect(() => edlDocumentSchema.parse(doc(7, [seg({ crossfadeCurve: 'log' })]))).toThrow();
    expect(() => edlDocumentSchema.parse(doc(7, [seg({ sourceKind: 'blob' })]))).toThrow();
  });
});
