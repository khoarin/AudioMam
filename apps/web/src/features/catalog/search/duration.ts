/**
 * Duration conversions for the advanced-search duration filter (Sprint 14, feature 022). The UI works
 * in mm:ss; the API carries whole seconds (the back-end converts to milliseconds — T016 unit boundary).
 */

/** mm:ss → whole seconds. A bare number is read as minutes. Blank / invalid → undefined (FR-007). */
export function parseMmSs(input: string): number | undefined {
  const raw = input.trim();
  if (!raw) return undefined;
  const parts = raw.split(':');
  if (parts.length === 2) {
    const minutes = Number(parts[0]);
    const seconds = Number(parts[1]);
    if (Number.isFinite(minutes) && Number.isFinite(seconds) && minutes >= 0 && seconds >= 0) {
      return Math.round(minutes * 60 + seconds);
    }
    return undefined;
  }
  const bare = Number(raw);
  return Number.isFinite(bare) && bare >= 0 ? Math.round(bare * 60) : undefined;
}

/** Whole seconds → mm:ss for display. */
export function formatMmSs(seconds?: number): string {
  if (seconds == null) return '';
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}
