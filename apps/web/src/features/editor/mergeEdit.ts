import { type EditAssetDto, type MediaFormat, uploadEditAsset } from '@lib/apiClient';
import {
  type SegmentRef,
  mergeExtent,
  sourceFramesFromDuration,
} from './engine/edlModel';
import { type RenderRangeOptions, renderRange } from './engine/renderEdit';
import { sourceMediaUrl } from './engine/assetSources';
import { useEditorStore } from './editorStore';
import type { Edl } from './engine/edlModel';

/**
 * Merge orchestration glue (Sprint 22 US2, FR-006/FR-007): compute the extent (pure `mergeExtent` —
 * refusals cost no render round-trip), render the MEMBER-FILTERED span offline (everything the
 * members play, per-track levels applied), upload the bounce as an owner-scoped edit asset, then
 * commit the timeline swap as ONE undo step (`applyMergeCommit`). A render/upload failure leaves
 * the timeline unchanged (FR-016 — no commit). Deps are injectable for tests (029 pattern).
 */

export interface MergeDeps {
  render: (edl: Edl, options: RenderRangeOptions) => Promise<Uint8Array>;
  upload: (bytes: Uint8Array) => Promise<EditAssetDto>;
}

export type MergeOutcome = 'merged' | 'refused' | 'failed';

/** The playback resolver over the store's source info (assets route via the registry). */
function storeResolver() {
  const { sourceInfo } = useEditorStore.getState();
  return (id: string): { url: string; format: MediaFormat } | null => {
    const format = (sourceInfo[id]?.format ?? 'pcm_wav') as MediaFormat;
    return { url: sourceMediaUrl(id), format };
  };
}

const defaultDeps: MergeDeps = {
  render: (edl, options) => renderRange(edl, storeResolver(), options),
  upload: (bytes) => uploadEditAsset(new Blob([bytes as BlobPart], { type: 'audio/wav' })),
};

/** Merge the given member refs into one asset-backed segment. */
export async function mergeSelectionRefs(
  refs: readonly SegmentRef[],
  deps: Partial<MergeDeps> = {},
): Promise<MergeOutcome> {
  const store = useEditorStore.getState();
  const extent = mergeExtent(store.edl, refs);
  if (!extent) return 'refused'; // <2 members / locked / unselected overlap — no render round-trip

  const render = deps.render ?? defaultDeps.render;
  const upload = deps.upload ?? defaultDeps.upload;
  try {
    const bytes = await render(store.edl, {
      startFrames: extent.spanStart,
      endFrames: extent.spanEnd,
      segmentIds: refs.map((r) => r.segmentId),
    });
    const asset = await upload(bytes);
    const frames = sourceFramesFromDuration(asset.durationMs, asset.sampleRateHz);
    useEditorStore.getState().applyMergeCommit(
      refs,
      {
        id: asset.id,
        frames,
        durationMs: asset.durationMs,
        sampleRateHz: asset.sampleRateHz,
        channels: asset.channels,
      },
      extent,
    );
    return 'merged';
  } catch {
    return 'failed'; // FR-016 — the timeline is untouched (no commit happened)
  }
}
