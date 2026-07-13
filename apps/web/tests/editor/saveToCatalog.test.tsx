import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useEditorStore } from '@features/editor/editorStore';
import { useSelectionStore } from '@features/editor/selectionStore';
import { useTransportStore } from '@features/editor/transportStore';
import { saveToCatalog, type SaveToCatalogDeps } from '@features/editor/io/saveToCatalog';

/**
 * Sprint 22 US3 (T037) — the save-into-catalog glue: scope routing (whole edit / frame-exact
 * all-tracks RANGE mixdown / solo segment — clarification Q9), refusals before any render
 * round-trip, upload wiring (folder + name + PCM/BWF format — clarification Q6), abort → cancelled,
 * and a 403 surfaced as the up-front write-permission refusal (FR-009). Saving never mutates the
 * edit (read-only — FR-013's reversibility lives in the catalog trash, not editor undo).
 */

const source = (id: string) => ({ id, durationMs: 1000, sampleRateHz: 48_000, name: id });
const seg0 = () => useEditorStore.getState().edl.tracks[0].segments[0];

const fileDto = { id: 'file-1', folderId: 'folder-1', name: 'render' };

const okDeps = (): SaveToCatalogDeps => ({
  render: vi.fn(async () => new Uint8Array([82, 73, 70, 70])),
  upload: vi.fn(async () => fileDto as never),
});

const req = (over: Partial<Parameters<typeof saveToCatalog>[0]> = {}) => ({
  scope: 'edit' as const,
  folderId: 'folder-1',
  name: 'render',
  format: 'pcm_wav' as const,
  ...over,
});

describe('saveToCatalog glue (US3)', () => {
  beforeEach(() => {
    useEditorStore.getState().newEdit();
    useTransportStore.getState().reset();
    useSelectionStore.getState().reset();
    useEditorStore.getState().addSource(source('a'));
  });

  it("scope 'edit' renders the whole edit and uploads with folder/name/format", async () => {
    const deps = okDeps();
    const outcome = await saveToCatalog(req(), deps);

    expect(outcome).toEqual({ kind: 'saved', file: fileDto });
    expect(deps.render).toHaveBeenCalledWith(expect.anything(), { kind: 'edit' });
    expect(deps.upload).toHaveBeenCalledWith(
      'folder-1', expect.any(Uint8Array), 'render', 'pcm_wav', undefined,
    );
    expect(useEditorStore.getState().dirty).toBe(true); // addSource made it dirty; save does NOT commit
  });

  it("scope 'selection' renders the frame-exact ALL-TRACKS range mixdown (Q9)", async () => {
    useTransportStore.getState().setSelection({ inFrames: 12_000, outFrames: 36_000 });
    const deps = okDeps();

    await saveToCatalog(req({ scope: 'selection', format: 'bwf' }), deps);

    expect(deps.render).toHaveBeenCalledWith(
      expect.anything(),
      { kind: 'range', startFrames: 12_000, endFrames: 36_000 },
    );
    expect(deps.upload).toHaveBeenCalledWith('folder-1', expect.any(Uint8Array), 'render', 'bwf', undefined);
  });

  it("scope 'selection' is refused without a (non-zero) time-range — no render round-trip", async () => {
    const deps = okDeps();
    expect(await saveToCatalog(req({ scope: 'selection' }), deps)).toEqual({ kind: 'refused' });
    useTransportStore.getState().setSelection({ inFrames: 500, outFrames: 500 });
    expect(await saveToCatalog(req({ scope: 'selection' }), deps)).toEqual({ kind: 'refused' });
    expect(deps.render).not.toHaveBeenCalled();
  });

  it("scope 'segment' renders exactly ONE selected segment solo", async () => {
    const s = seg0();
    useSelectionStore.getState().selectOnly({ trackIndex: 0, segmentId: s.id });
    const deps = okDeps();

    await saveToCatalog(req({ scope: 'segment' }), deps);

    expect(deps.render).toHaveBeenCalledWith(
      expect.anything(),
      { kind: 'segment', trackIndex: 0, segmentId: s.id },
    );
  });

  it("scope 'segment' is refused without exactly one selected segment", async () => {
    const deps = okDeps();
    expect(await saveToCatalog(req({ scope: 'segment' }), deps)).toEqual({ kind: 'refused' });
    expect(deps.render).not.toHaveBeenCalled();
  });

  it('an aborted upload reports cancelled (no file, no error)', async () => {
    const outcome = await saveToCatalog(req(), {
      render: async () => new Uint8Array([0]),
      upload: async () => {
        const err = new DOMException('aborted', 'AbortError');
        throw err;
      },
    });
    expect(outcome).toEqual({ kind: 'cancelled' });
  });

  it('a server 403 surfaces as the write-permission refusal (FR-009)', async () => {
    const outcome = await saveToCatalog(req(), {
      render: async () => new Uint8Array([0]),
      upload: async () => {
        throw Object.assign(new Error('forbidden'), { status: 403 });
      },
    });
    expect(outcome).toEqual({ kind: 'failed', reason: 'forbidden' });
  });

  it('any other failure reports failed with no timeline change', async () => {
    const undoDepth = useEditorStore.getState().history.past.length;
    const outcome = await saveToCatalog(req(), {
      render: async () => new Uint8Array([0]),
      upload: async () => {
        throw new Error('boom');
      },
    });
    expect(outcome).toEqual({ kind: 'failed', reason: 'failed' });
    expect(useEditorStore.getState().history.past.length).toBe(undoDepth);
  });
});
