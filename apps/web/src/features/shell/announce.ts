/**
 * Polite screen-reader announcement (Sprint 4, FR-012). Drag-to-dock and the keyboard "Move to region"
 * command relocate a panel into a different Dockview group, so the element that triggered the move
 * unmounts — an inline `aria-live` region would be torn down before it announces. A single, lazily
 * created live region appended to `document.body` survives those re-renders and announces the result.
 *
 * Assistive tech reads changes to a `role="status"` / `aria-live="polite"` region; clearing then setting
 * the text on the next frame guarantees a change event even for an identical message.
 */
let region: HTMLElement | null = null;

function liveRegion(): HTMLElement {
  if (region && region.isConnected) return region;
  region = document.createElement('div');
  region.setAttribute('role', 'status');
  region.setAttribute('aria-live', 'polite');
  // Visually hidden but available to assistive tech.
  region.className = 'sr-only';
  region.dataset.slot = 'shell-live-region';
  document.body.appendChild(region);
  return region;
}

export function announce(message: string): void {
  const el = liveRegion();
  el.textContent = '';
  // A microtask/frame gap forces AT to re-read even an unchanged string.
  requestAnimationFrame(() => {
    el.textContent = message;
  });
}
