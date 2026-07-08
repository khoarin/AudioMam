import type { MediaFormat } from '@lib/apiClient';

/** Format a media duration as mm:ss (whole minutes are not wrapped: 62 min → "62:03"). */
export function formatDurationMs(durationMs: number): string {
  const totalSeconds = Math.floor(durationMs / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

/** i18n key of a media format's display label (`catalog.browser.format.*`). */
export function mediaFormatKey(format: MediaFormat): string {
  return `catalog.browser.format.${format}`;
}
