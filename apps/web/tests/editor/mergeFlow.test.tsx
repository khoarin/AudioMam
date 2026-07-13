import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useEditorStore } from '@features/editor/editorStore';
import { useSelectionStore } from '@features/editor/selectionStore';
import { useTransportStore } from '@features/editor/transportStore';
import { mergeSelectionRefs, type MergeDeps } from '@features/editor/io/mergeEdit';
import { isAssetSource } from '@features/editor/engine/assetSources';

/**
 * Sprint 22 US2 (T025) — the merge flow end-to-end at the store/glue: render the member-filtered
 * span → upload the bounce as an edit asset → ONE commit replacing the members with the
 * asset-backed segment (undo restores everything); an upload failure leaves the timeline unchanged
 * (FR-016); single/empty selections and locked members are refused before any render round-trip;
 * a cross-track merge lands on the topmost involved track with emptied tracks kept.
 */

const source = (id: string) => ({ id, durationMs: 1000, sampleRateHz: 48_000, name: id });
const track0 = () => useEditorStore.getState().edl.tracks[0];
const segs = () => [...track0().segments].sort((a, b) => a.positionFrames - b.positionFrames);

const okDeps = (): MergeDeps => ({
  render: vi.fn(async () => new Uint8Array([82, 73, 70, 70])), // "RIFF" — content is irrelevant here
  upload: vi.fn(async () => ({ id: 'asset-1', durationMs: 2_000, sampleRateHz: 48_000, channels: 1, bitDepth: 16, sizeBytes: 4 })),
});

function selectAll(): { trackIndex: number; segmentId: string }[] {
  const refs = track0().segments.map((s) => ({ trackIndex: 0, segmentId: s.id }));
  useSelectionStore.setState({ selected: refs });
  return refs;
}

describe('merge flow (US2)', () => {
  beforeEach(() => {
    useEditorStore.getState().newEdit();
    useTransportStore.getState().reset();
    useSelectionStore.getState().reset();
  });

  it('merges a selection into one asset-backed segment as ONE undo step', async () => {
    useEditorStore.getState().addSource(source('a'));
    useEditorStore.getState().addSource(source('b'));
    const refs = selectAll();
    const deps = okDeps();

    const outcome = await mergeSelectionRefs(refs, deps);

    expect(outcome).toBe('merged');
    expect(deps.render).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ startFrames: 0, endFrames: 96_000, segmentIds: refs.map((r) => r.segmentId) }),
    );
    expect(segs()).toHaveLength(1);
    expect(segs()[0].sourceKind).toBe('asset');
    expect(segs()[0].sourceFileId).toBe('asset-1');
    expect(segs()[0].sourceOutFrames).toBe(96_000); // asset frames = 2 000 ms at 48 kHz
    expect(isAssetSource('asset-1')).toBe(true); // resolvers route it to /editor/assets/{id}/media

    useEditorStore.getState().undo(); // ONE step restores the pre-merge arrangement
    expect(segs()).toHaveLength(2);
    expect(segs().every((s) => s.sourceKind === undefined)).toBe(true);
  });

  it('an upload failure leaves the timeline unchanged — no commit (FR-016)', async () => {
    useEditorStore.getState().addSource(source('a'));
    useEditorStore.getState().addSource(source('b'));
    const refs = selectAll();
    const undoDepth = useEditorStore.getState().history.past.length;

    const outcome = await mergeSelectionRefs(refs, {
      render: async () => new Uint8Array([0]),
      upload: async () => {
        throw new Error('network down');
      },
    });

    expect(outcome).toBe('failed');
    expect(segs()).toHaveLength(2); // untouched
    expect(useEditorStore.getState().history.past.length).toBe(undoDepth);
  });

  it('refuses a single-segment or empty selection BEFORE any render round-trip', async () => {
    useEditorStore.getState().addSource(source('a'));
    const deps = okDeps();

    expect(await mergeSelectionRefs([{ trackIndex: 0, segmentId: segs()[0].id }], deps)).toBe('refused');
    expect(await mergeSelectionRefs([], deps)).toBe('refused');
    expect(deps.render).not.toHaveBeenCalled();
  });

  it('refuses a locked member (FR-007)', async () => {
    useEditorStore.getState().addSource(source('a'));
    useEditorStore.getState().addSource(source('b'));
    const refs = selectAll();
    useSelectionStore.setState({ selected: [refs[0]] });
    useEditorStore.getState().setSelectionLocked(true);
    useSelectionStore.setState({ selected: refs });

    const deps = okDeps();
    expect(await mergeSelectionRefs(refs, deps)).toBe('refused');
    expect(deps.render).not.toHaveBeenCalled();
  });

  it('a cross-track merge lands on the topmost involved track and keeps the emptied track', async () => {
    useEditorStore.getState().addSource(source('a'), 0);
    useEditorStore.getState().addTrack();
    useEditorStore.getState().addSource(source('b'), 1);
    const refs = [
      { trackIndex: 0, segmentId: useEditorStore.getState().edl.tracks[0].segments[0].id },
      { trackIndex: 1, segmentId: useEditorStore.getState().edl.tracks[1].segments[0].id },
    ];
    useSelectionStore.setState({ selected: refs });

    const outcome = await mergeSelectionRefs(refs, okDeps());

    expect(outcome).toBe('merged');
    const edl = useEditorStore.getState().edl;
    expect(edl.tracks).toHaveLength(2); // emptied track KEPT (Q10)
    expect(edl.tracks[0].segments.some((s) => s.sourceKind === 'asset')).toBe(true);
    expect(edl.tracks[1].segments).toHaveLength(0);
  });

  it('save → reopen keeps the asset segment and re-registers its source kind', async () => {
    useEditorStore.getState().addSource(source('a'));
    useEditorStore.getState().addSource(source('b'));
    await mergeSelectionRefs(selectAll(), okDeps());

    const document = JSON.parse(JSON.stringify(useEditorStore.getState().edl));
    useEditorStore.getState().newEdit();
    expect(isAssetSource('asset-1')).toBe(false); // a fresh edit clears the registry

    useEditorStore.getState().loadDocument(document, { id: 'e1', name: 'edit', unresolvedSourceIds: [] });
    expect(segs()[0].sourceKind).toBe('asset');
    expect(isAssetSource('asset-1')).toBe(true); // re-registered from the document on load
  });
});
