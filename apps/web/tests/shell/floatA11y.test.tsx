import { describe, expect, it } from 'vitest';
import { decorateFloatingGroups } from '@features/shell/floatingA11y';

/**
 * floatingA11y (Sprint 5, FR-013/FR-018) — Dockview floating groups ship with no window/dialog role or
 * accessible name; this layer tags them. The decoration is DOM-level (jsdom has no real floating DOM), so
 * it is unit-tested against a synthetic container; the live floating window is verified in Playwright.
 */
// Mirrors the NATIVE dockview 6.x DOM: tabs are .dv-tab elements (no ARIA tab role — the custom
// tabs were removed in 012); the active one carries .dv-active-tab.
function makeFloatingContainer(activeTabText: string): HTMLElement {
  const root = document.createElement('div');
  root.innerHTML = `
    <div class="dv-resize-container" aria-level="0">
      <div class="dv-tab">Info</div>
      <div class="dv-tab dv-active-tab">${activeTabText}</div>
    </div>`;
  document.body.appendChild(root);
  return root;
}

const label = (panel: string) => `${panel} (floating)`;

describe('decorateFloatingGroups', () => {
  it('tags each floating group with a dialog role + the active-panel accessible name (FR-013)', () => {
    const root = makeFloatingContainer('Effects');
    decorateFloatingGroups(root, label);
    const container = root.querySelector<HTMLElement>('.dv-resize-container')!;
    expect(container.getAttribute('role')).toBe('dialog');
    expect(container.getAttribute('aria-label')).toBe('Effects (floating)');
    expect(container.getAttribute('aria-modal')).toBe('false');
    // dockview's invalid aria-level="0" is stripped (not allowed on role="dialog").
    expect(container.hasAttribute('aria-level')).toBe(false);
  });

  it('is idempotent and a no-op on a null root', () => {
    const root = makeFloatingContainer('Mixer');
    decorateFloatingGroups(root, label);
    decorateFloatingGroups(root, label);
    expect(root.querySelectorAll('[role="dialog"]')).toHaveLength(1);
    expect(() => decorateFloatingGroups(null, label)).not.toThrow();
  });
});
