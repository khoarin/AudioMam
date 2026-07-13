import { useSelectionStore } from '../selectionStore';

/**
 * Rubber-band lasso rectangle overlay (Sprint 17, feature 025, FR-011). Purely visual — it reads the
 * in-progress lasso rect from the selection store and draws a theme-token rectangle over the lane
 * area. The rect is in timeline pixels (x from time 0, y down the lanes); `offsetPx` shifts it past
 * the sticky track-header column so it aligns with the segments. DPR-crisp (a 1px CSS border).
 */
export function LassoOverlay({ offsetPx }: Readonly<{ offsetPx: number }>) {
  const lasso = useSelectionStore((s) => s.lasso);
  if (!lasso) return null;

  const left = Math.min(lasso.x0, lasso.x1) + offsetPx;
  const top = Math.min(lasso.y0, lasso.y1);
  const width = Math.abs(lasso.x1 - lasso.x0);
  const height = Math.abs(lasso.y1 - lasso.y0);

  return (
    <div
      aria-hidden
      data-slot="lasso-overlay"
      className="border-primary bg-primary/10 pointer-events-none absolute z-20 border"
      style={{ left: `${left}px`, top: `${top}px`, width: `${width}px`, height: `${height}px` }}
    />
  );
}
