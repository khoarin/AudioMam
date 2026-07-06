import { describe, expect, it } from 'vitest';
import { screen } from '@testing-library/react';
import { renderWithProviders } from '../test-utils';
import { WorkspaceDock } from '@features/shell/WorkspaceDock';

/**
 * US1 / FR-001 / FR-005 / FR-006 / contract C1+C3+C4. The dock builds its default arrangement from the
 * registry using native Dockview panels (one per registry entry, editor included as a normal panel —
 * FR-013), under the token-mapped theme classes, with no bespoke tab component. Live drag/split/reorder
 * geometry is verified in Playwright (jsdom has no layout engine); RTL asserts the build + chrome.
 */
describe('WorkspaceDock default arrangement', () => {
  it('builds the default arrangement with every registry panel (US1/FR-001/FR-013)', () => {
    renderWithProviders(<WorkspaceDock />);
    for (const name of [
      'Folders',
      'Search',
      'Clipbin',
      'Editor',
      'Effects',
      'Info',
      'Segment',
      'Mixer',
    ]) {
      expect(screen.getByRole('region', { name })).toBeInTheDocument();
    }
  });

  it('hosts the dock under the token-mapped Dockview theme classes following the active mode (FR-006/C4)', () => {
    const { container } = renderWithProviders(<WorkspaceDock />);
    const host = container.querySelector('[data-slot="workspace-dock"]');
    // The audiomam override is always present; the base class follows the effective light/dark theme.
    expect(host).toHaveClass('dockview-theme-audiomam');
    expect(host?.className).toMatch(/dockview-theme-(light|dark)/);
  });

  it('uses native tabs — no bespoke DockTabs markup (FR-005/C3)', () => {
    const { container } = renderWithProviders(<WorkspaceDock />);
    expect(container.querySelector('[data-slot="dock-tabs"]')).toBeNull();
  });
});
