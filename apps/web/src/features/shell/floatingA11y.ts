/**
 * Floating-window accessibility layer (FR-012) — part of the keyboard/ARIA exception sanctioned by §VI/§I.
 * Dockview's floating groups render as plain containers with **no window/dialog role or accessible name**,
 * so this decorator tags each floating-group container with `role="dialog"` and an accessible name derived
 * from its active tab, and is re-run on every layout change. The labelled keyboard **Re-dock / Float /
 * Close** controls are supplied by `DockPanelActions` (the group-header actions menu).
 *
 * The decoration is DOM-level (jsdom has no real Dockview floating DOM), so it is unit-tested here against
 * a synthetic container and verified end-to-end in Playwright (the project's geometry/DOM-in-Playwright
 * rule, §IX).
 */

/** Dockview's floating-group container class (dockview-react@6.x). */
export const FLOATING_GROUP_SELECTOR = '.dv-resize-container';

/**
 * Tag every floating-group container under `root` with a window/dialog role + accessible name (the active
 * panel title), so assistive tech announces a floated panel as a window (FR-013). Idempotent.
 */
export function decorateFloatingGroups(
  root: HTMLElement | null,
  windowLabel: (panel: string) => string,
  selector: string = FLOATING_GROUP_SELECTOR,
): void {
  if (!root) return;
  root.querySelectorAll<HTMLElement>(selector).forEach((container) => {
    container.setAttribute('role', 'dialog');
    // Floating panels are non-modal — the dock stays interactive behind them (FR-008).
    container.setAttribute('aria-modal', 'false');
    // dockview stamps aria-level="0" on the container — an invalid value, and not an allowed
    // attribute on role="dialog" (axe: aria-valid-attr-value / aria-allowed-attr). Strip it.
    container.removeAttribute('aria-level');
    // Native dockview tabs carry no ARIA tab role (the custom tabs were removed in 012) — the
    // active tab is marked with dockview's `.dv-active-tab` class.
    const activeTab = container.querySelector<HTMLElement>('.dv-tab.dv-active-tab');
    const panel = activeTab?.textContent?.trim() ?? '';
    container.setAttribute('aria-label', windowLabel(panel));
  });
}
