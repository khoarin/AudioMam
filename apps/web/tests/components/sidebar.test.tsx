import { describe, expect, it } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Sidebar, SidebarItem } from '@components/ui/sidebar';
import { renderWithTheme } from '../test-utils';
import { expectNoA11yViolations } from '../a11y/axe-helper';

function Example() {
  return (
    <Sidebar aria-label="Primary navigation">
      <SidebarItem active>Library</SidebarItem>
      <SidebarItem>Folders</SidebarItem>
    </Sidebar>
  );
}

describe('Sidebar navigation', () => {
  it('marks the active item and is keyboard navigable', async () => {
    const user = userEvent.setup();
    renderWithTheme(<Example />);

    const active = screen.getByRole('button', { name: 'Library' });
    expect(active).toHaveAttribute('aria-current', 'page');

    await user.tab();
    expect(active).toHaveFocus();
  });

  it.each(['light', 'dark'] as const)('has no accessibility violations (%s)', async (theme) => {
    const { container } = renderWithTheme(<Example />, { theme });
    await expectNoA11yViolations(container);
  });
});
