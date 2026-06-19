import { describe, expect, it } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { toast } from 'sonner';
import { Toaster } from '@components/ui/sonner';
import { Button } from '@components/ui/button';
import { renderWithTheme } from '../test-utils';

function Example() {
  return (
    <>
      <Button onClick={() => toast.success('Saved')}>Notify</Button>
      <Toaster />
    </>
  );
}

describe('Toaster (notifications)', () => {
  it.each(['light', 'dark'] as const)('shows a status notification in the %s theme', async (theme) => {
    const user = userEvent.setup();
    renderWithTheme(<Example />, { theme });

    await user.click(screen.getByRole('button', { name: 'Notify' }));
    expect(await screen.findByText('Saved')).toBeInTheDocument();
  });
});
