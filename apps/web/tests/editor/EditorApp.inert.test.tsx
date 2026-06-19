import { describe, expect, it } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithProviders } from '../test-utils';
import { EditorApp } from '@features/editor/EditorApp';

// SC-003 / FR-005: placeholders are visibly non-functional — activating them does nothing and
// throws no error (no audio/record/edit/import/persistence exists this sprint).
describe('Editor placeholders are inert', () => {
  it('transport controls are marked non-functional and do nothing when activated', async () => {
    const user = userEvent.setup();
    renderWithProviders(<EditorApp />);

    const play = screen.getByRole('button', { name: 'Play' });
    expect(play).toHaveAttribute('aria-disabled', 'true');

    await user.click(play);
    await user.click(screen.getByRole('button', { name: 'Record' }));

    // Still on the editor surface; no error/alert surfaced.
    expect(screen.getByRole('toolbar', { name: /transport/i })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('clip blocks and track-state chips are inert', async () => {
    const user = userEvent.setup();
    renderWithProviders(<EditorApp />);

    const clip = screen.getByRole('button', { name: /clip intro/i });
    expect(clip).toHaveAttribute('aria-disabled', 'true');
    await user.click(clip);

    const arm = screen.getByRole('button', { name: /arm track narration/i });
    await user.click(arm);

    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByText(/no audio loaded/i)).toBeInTheDocument();
  });
});
