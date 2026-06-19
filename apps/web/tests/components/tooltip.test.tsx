import { describe, expect, it } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@components/ui/tooltip';
import { renderWithTheme } from '../test-utils';
import { expectNoA11yViolations } from '../a11y/axe-helper';

function Example() {
  return (
    <TooltipProvider delayDuration={0}>
      <Tooltip>
        <TooltipTrigger>Help</TooltipTrigger>
        <TooltipContent>More info</TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}

describe('Tooltip', () => {
  it('reveals its content on focus', async () => {
    const user = userEvent.setup();
    renderWithTheme(<Example />);

    await user.tab(); // focus the trigger
    expect(await screen.findAllByText('More info')).not.toHaveLength(0);
  });

  it('has an accessible trigger with no violations', async () => {
    const { container } = renderWithTheme(<Example />, { theme: 'dark' });
    expect(screen.getByRole('button', { name: 'Help' })).toBeInTheDocument();
    await expectNoA11yViolations(container);
  });
});
