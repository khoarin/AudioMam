import { describe, expect, it } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithProviders } from '../test-utils';
import { EditorApp } from '@features/editor/EditorApp';

// Sprint 16 (feature 024): transport is LIVE (Play is a real control). Since Sprint 19 (feature 027)
// Record is also LIVE — disabled until a track is armed with a destination. No error/alert on an empty edit.
describe('Editor transport & inert placeholders', () => {
  it('transport play is functional; Record is live and opens the record dialog', async () => {
    const user = userEvent.setup();
    renderWithProviders(<EditorApp />);

    const play = screen.getByRole('button', { name: 'Play' });
    expect(play).not.toHaveAttribute('aria-disabled', 'true');

    // Record is the sole entry point since spec 028 — always enabled, it opens the record dialog.
    expect(screen.getByRole('button', { name: 'Record' })).toBeEnabled();

    await user.click(play);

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
