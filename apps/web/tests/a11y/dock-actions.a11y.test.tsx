import { describe, expect, it, vi } from 'vitest';
import type { ComponentProps } from 'react';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithProviders } from '../test-utils';
import { expectNoA11yViolations } from './axe-helper';
import { DockPanelActions } from '@features/shell/DockPanelActions';

/**
 * FR-012 / SC-006 / contract C6. The group-header actions menu is the sanctioned keyboard/ARIA layer:
 * every drag action (move / float / close) has a keyboard-operable equivalent with accessible names, and
 * the menu has no axe violations. Built on shadcn's keyboard-operable DropdownMenu over native Dockview
 * APIs only.
 */
function makeProps(overrides: { location?: 'grid' | 'floating' } = {}) {
  const moveTo = vi.fn();
  const close = vi.fn();
  const addFloatingGroup = vi.fn();
  const props = {
    activePanel: {
      id: 'effects',
      params: { panelId: 'effects', titleKey: 'shell.panel.effects' },
      api: { moveTo, close },
    },
    group: {
      api: {
        location: { type: overrides.location ?? 'grid' },
        // The component subscribes to live location changes (float→re-dock menu correctness).
        onDidLocationChange: () => ({ dispose: () => {} }),
      },
    },
    containerApi: { groups: [], getPanel: () => undefined, addFloatingGroup },
  } as unknown as ComponentProps<typeof DockPanelActions>;
  return { props, moveTo, close, addFloatingGroup };
}

describe('DockPanelActions — keyboard/ARIA layer (FR-012)', () => {
  it('exposes a named trigger and keyboard-reachable Move / Float / Close with no a11y violations', async () => {
    const user = userEvent.setup();
    const { props, addFloatingGroup } = makeProps();
    renderWithProviders(<DockPanelActions {...props} />);

    const trigger = screen.getByRole('button', { name: /effects options/i });
    await user.click(trigger);

    // Move-to-region commands + Float + Close are all menu items.
    expect(await screen.findByRole('menuitem', { name: /float/i })).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: /^close$/i })).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: /left/i })).toBeInTheDocument();

    // Audit the opened menu subtree (full-shell landmark audit lives in shell.a11y.test.tsx).
    await expectNoA11yViolations(screen.getByRole('menu'));

    await user.click(screen.getByRole('menuitem', { name: /float/i }));
    expect(addFloatingGroup).toHaveBeenCalledTimes(1);
  });

  it('offers Re-dock instead of Float when the group is floating', async () => {
    const user = userEvent.setup();
    const { props } = makeProps({ location: 'floating' });
    renderWithProviders(<DockPanelActions {...props} />);

    await user.click(screen.getByRole('button', { name: /effects options/i }));
    expect(await screen.findByRole('menuitem', { name: /re-dock/i })).toBeInTheDocument();
    expect(screen.queryByRole('menuitem', { name: /^float$/i })).toBeNull();
  });
});
