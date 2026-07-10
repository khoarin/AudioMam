/**
 * Pure zoom math for the editor timeline (Sprint 16, feature 024). Zoom is a runtime view concern
 * expressed as `pxPerSecond` (CSS px per timeline second); nothing here is persisted (research §6).
 * Framework-free and unit-tested without a DOM.
 */

export const MIN_PX_PER_SECOND = 4;
export const MAX_PX_PER_SECOND = 2000;
export const ZOOM_FACTOR = 1.5;

const clampPx = (px: number): number => Math.min(MAX_PX_PER_SECOND, Math.max(MIN_PX_PER_SECOND, px));

/** Zoom in (factor > 1) or out (factor < 1) from a current scale, clamped to sane bounds. */
export function zoomBy(pxPerSecond: number, factor: number): number {
  return clampPx(pxPerSecond * factor);
}

export const zoomIn = (pxPerSecond: number): number => zoomBy(pxPerSecond, ZOOM_FACTOR);
export const zoomOut = (pxPerSecond: number): number => zoomBy(pxPerSecond, 1 / ZOOM_FACTOR);

/** px-per-second so the whole edit (`editSeconds`) fits `viewportWidth`; clamped, min 1 s of content. */
export function fitAll(editSeconds: number, viewportWidth: number): number {
  const seconds = Math.max(1, editSeconds);
  return clampPx(viewportWidth / seconds);
}

/**
 * New `scrollLeft` after rescaling so the timeline second at `anchorTime` stays under the same
 * viewport pixel (FR-008 anchor preservation). `anchorTime` is seconds; scroll values are px.
 */
export function anchorScrollLeft(
  anchorTimeSeconds: number,
  oldPxPerSecond: number,
  newPxPerSecond: number,
  currentScrollLeft: number,
): number {
  const viewportOffset = anchorTimeSeconds * oldPxPerSecond - currentScrollLeft;
  return Math.max(0, anchorTimeSeconds * newPxPerSecond - viewportOffset);
}
