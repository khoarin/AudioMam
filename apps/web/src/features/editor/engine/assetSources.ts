import type { Edl } from './edlModel';

/**
 * Runtime registry of EDIT-ASSET source ids (Sprint 22 US2, research §4). Segment source ids are
 * plain guids, so resolvers cannot tell a catalog file from an edit asset by the id alone — this
 * registry records which ids are assets (populated when a merge commits and when a loaded document
 * carries `sourceKind: "asset"` segments) so every media/decode path can route them to
 * `/api/editor/assets/{id}/media` instead of `/api/files/{id}/media`. Never serialized — the
 * envelope's `sourceKind` field is the persisted truth.
 */

const API_BASE = (import.meta.env.VITE_API_BASE as string | undefined) ?? '/api';

const assetIds = new Set<string>();

/** The media URL for ANY editor source id — a catalog file or an edit asset (routed by the registry). */
export function sourceMediaUrl(id: string): string {
  return isAssetSource(id) ? `${API_BASE}/editor/assets/${id}/media` : `${API_BASE}/files/${id}/media`;
}

export function registerAssetSource(id: string): void {
  assetIds.add(id);
}

export function isAssetSource(id: string): boolean {
  return assetIds.has(id);
}

/** Reset on New edit / load (the document then re-populates via {@link registerAssetSourcesFrom}). */
export function clearAssetSources(): void {
  assetIds.clear();
}

/** Register every asset-backed segment source of a loaded document. */
export function registerAssetSourcesFrom(edl: Edl): void {
  for (const track of edl.tracks) {
    for (const seg of track.segments) {
      if (seg.sourceKind === 'asset') assetIds.add(seg.sourceFileId);
    }
  }
}
