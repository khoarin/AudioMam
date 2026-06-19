import { describe, expect, it } from 'vitest';
import { screen } from '@testing-library/react';
import { Card, CardContent, CardHeader, CardTitle } from '@components/ui/card';
import { renderWithTheme } from '../test-utils';
import { expectNoA11yViolations } from '../a11y/axe-helper';

describe('Card', () => {
  it.each(['light', 'dark'] as const)('renders content in the %s theme', (theme) => {
    renderWithTheme(
      <Card>
        <CardHeader>
          <CardTitle>Panel</CardTitle>
        </CardHeader>
        <CardContent>Body</CardContent>
      </Card>,
      { theme },
    );
    expect(screen.getByText('Panel')).toBeInTheDocument();
    expect(screen.getByText('Body')).toBeInTheDocument();
  });

  it('has no accessibility violations', async () => {
    const { container } = renderWithTheme(
      <Card>
        <CardContent>Body</CardContent>
      </Card>,
    );
    await expectNoA11yViolations(container);
  });
});
