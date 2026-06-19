import { describe, expect, it } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@components/ui/tabs';
import { renderWithTheme } from '../test-utils';
import { expectNoA11yViolations } from '../a11y/axe-helper';

function Example() {
  return (
    <Tabs defaultValue="one">
      <TabsList>
        <TabsTrigger value="one">One</TabsTrigger>
        <TabsTrigger value="two">Two</TabsTrigger>
      </TabsList>
      <TabsContent value="one">First panel</TabsContent>
      <TabsContent value="two">Second panel</TabsContent>
    </Tabs>
  );
}

describe('Tabs', () => {
  it('switches the selected panel', async () => {
    const user = userEvent.setup();
    renderWithTheme(<Example />);

    expect(screen.getByText('First panel')).toBeInTheDocument();
    await user.click(screen.getByRole('tab', { name: 'Two' }));
    expect(await screen.findByText('Second panel')).toBeInTheDocument();
  });

  it('has no accessibility violations', async () => {
    const { container } = renderWithTheme(<Example />, { theme: 'dark' });
    await expectNoA11yViolations(container);
  });
});
