import { beforeEach, describe, expect, it } from 'vitest';
import { screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { server } from '@/mocks/server';
import { renderWithProviders } from '../test-utils';
import { Toolbar } from '@features/shell/Toolbar';
import { useToolbarStore } from '@features/shell/toolbarStore';

const flag = (on: boolean) =>
  http.get('http://localhost/api/features', () =>
    HttpResponse.json([{ name: 'ToolbarCustomization', enabled: on }]),
  );

// FR-002/FR-013: with the ToolbarCustomization flag OFF the toolbar row is the Sprint 2 labeled command
// surface whose controls are inert placeholders (no regression).
describe('Toolbar row (flag off)', () => {
  it('is a labeled command surface with inert placeholder controls', () => {
    renderWithProviders(<Toolbar />);

    expect(screen.getByRole('toolbar', { name: /toolbar/i })).toBeInTheDocument();
    const buttons = screen.getAllByRole('button');
    expect(buttons.length).toBeGreaterThan(0);
    for (const button of buttons) {
      expect(button).toHaveAttribute('data-placeholder', 'inert');
    }
  });
});

/**
 * Sprint 6 (FR-001/005/010/013). Flag on ⇒ the store-driven customizable toolbar with disabled
 * placeholders and a keyboard-reachable customize affordance.
 */
describe('Toolbar (customization flag on)', () => {
  beforeEach(() => {
    localStorage.clear();
    useToolbarStore.getState().resetToDefault();
  });

  it('renders store buttons, placeholders disabled, customize affordance present', async () => {
    server.use(flag(true));
    renderWithProviders(<Toolbar />);
    expect(
      await screen.findByRole('button', { name: /customize toolbar/i }, { timeout: 5000 }),
    ).toBeInTheDocument();
    for (const name of ['Play', 'Stop', 'Record', 'Select tool', 'Cut tool']) {
      expect(screen.getByRole('button', { name })).toHaveAttribute('data-placeholder', 'inert');
    }
  });

  it('reflects the store order (FR-004)', async () => {
    server.use(flag(true));
    useToolbarStore.getState().reorder('stop', 'up');
    renderWithProviders(<Toolbar />);
    await screen.findByRole('button', { name: /customize toolbar/i }, { timeout: 5000 });
    const labels = screen.getAllByRole('button').map((b) => b.getAttribute('aria-label'));
    expect(labels.indexOf('Stop')).toBeLessThan(labels.indexOf('Play'));
  });
});
