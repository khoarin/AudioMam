import { describe, expect, it } from 'vitest';
import { screen } from '@testing-library/react';
import { List, ListEmpty, ListItem } from '@components/ui/list';
import { renderWithTheme } from '../test-utils';
import { expectNoA11yViolations } from '../a11y/axe-helper';

describe('List', () => {
  it.each(['light', 'dark'] as const)('renders rows with a selected state (%s)', (theme) => {
    renderWithTheme(
      <List>
        <ListItem>Alpha</ListItem>
        <ListItem active>Beta</ListItem>
      </List>,
      { theme },
    );
    expect(screen.getByText('Alpha')).toBeInTheDocument();
    expect(screen.getByText('Beta').closest('li')).toHaveAttribute('data-active');
  });

  it('renders an empty state', () => {
    renderWithTheme(<ListEmpty>Nothing here yet</ListEmpty>);
    expect(screen.getByText('Nothing here yet')).toBeInTheDocument();
  });

  it('has no accessibility violations', async () => {
    const { container } = renderWithTheme(
      <List>
        <ListItem>Alpha</ListItem>
      </List>,
    );
    await expectNoA11yViolations(container);
  });
});
