import { describe, expect, it } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithProviders } from '../test-utils';
import { EditorApp } from '@features/editor/EditorApp';

// Sprint 16 (feature 024): transport is now LIVE (Play is a real, enabled control). Record remains
// inert until Sprint 19. Activating the controls on an empty edit surfaces no error/alert.
describe('Editor transport & inert placeholders', () => {
  it('transport play is functional in S16 while Record stays inert', async () => {
    const user = userEvent.setup();
    renderWithProviders(<EditorApp />);

    const play = screen.getByRole('button', { name: 'Play' });
    expect(play).not.toHaveAttribute('aria-disabled', 'true');

    // Record is still a non-functional placeholder (recording arrives S19).
    expect(screen.getByRole('button', { name: 'Record' })).toHaveAttribute('aria-disabled', 'true');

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
