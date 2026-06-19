/**
 * Front-end feature gate for the in-progress demonstration surface (reference screen + component
 * gallery), so it never disrupts the Sprint 0 flow until ready (Principle III, FR-010). Default off.
 */
export function isShowcaseEnabled(): boolean {
  return import.meta.env.VITE_FEATURE_UI_SHOWCASE === 'true';
}
