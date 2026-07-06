import { describe, expect, it } from 'vitest';
import { renderWithProviders } from '../test-utils';
import { WorkspaceShell } from '@features/shell/WorkspaceShell';

// US1 / FR-007 / §VIII / §XV: the shell chrome is built from shared components and semantic tokens,
// with no ad-hoc color literals in inline styles.
describe('WorkspaceShell — shared components & tokens', () => {
  it('uses no ad-hoc color literals in inline styles', () => {
    const { container } = renderWithProviders(<WorkspaceShell />);
    for (const el of container.querySelectorAll('[style]')) {
      const style = el.getAttribute('style') ?? '';
      expect(style).not.toMatch(/#[0-9a-f]{3,8}/i);
      expect(style).not.toMatch(/oklch\(/i);
      expect(style).not.toMatch(/\brgba?\(/i);
      expect(style).not.toMatch(/\bhsla?\(/i);
    }
  });

  it('builds chrome from semantic tokens', () => {
    const { container } = renderWithProviders(<WorkspaceShell />);
    expect(container.querySelector('[data-slot="workspace-shell"]')?.className).toMatch(
      /bg-background/,
    );
    expect(container.querySelector('[data-slot="app-bar"]')?.className).toMatch(/bg-muted/);
    expect(container.querySelector('[data-slot="status-bar"]')?.className).toMatch(/bg-muted/);
  });
});
