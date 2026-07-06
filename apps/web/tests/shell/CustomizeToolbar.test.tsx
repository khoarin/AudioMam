import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { CustomizeToolbar } from '@features/shell/CustomizeToolbar';
import { useToolbarStore } from '@features/shell/toolbarStore';
import { useCustomizeStore } from '@features/shell/customizeStore';
import { announce } from '@features/shell/announce';

vi.mock('@features/shell/announce', () => ({ announce: vi.fn() }));

/**
 * Customize dialog (Sprint 6, FR-002/003/004/005/012). Lists shown + available commands; add/hide/keyboard
 * reorder mutate the store and announce; reset restores the default after a confirm.
 */
describe('CustomizeToolbar', () => {
  beforeEach(() => {
    localStorage.clear();
    useToolbarStore.getState().resetToDefault();
    useCustomizeStore.getState().setOpen(true);
    vi.mocked(announce).mockClear();
  });

  it('lists shown (hide/move) and available (add) commands when open', () => {
    render(<CustomizeToolbar />);
    expect(screen.getByRole('dialog', { name: /customize toolbar/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /hide play/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /add save/i })).toBeInTheDocument();
  });

  it('adds an available command and announces (FR-002)', async () => {
    const user = userEvent.setup();
    render(<CustomizeToolbar />);
    await user.click(screen.getByRole('button', { name: /add save/i }));
    expect(useToolbarStore.getState().shown).toContain('save');
    expect(announce).toHaveBeenCalled();
  });

  it('hides a shown command (FR-003)', async () => {
    const user = userEvent.setup();
    render(<CustomizeToolbar />);
    await user.click(screen.getByRole('button', { name: /hide play/i }));
    expect(useToolbarStore.getState().shown).not.toContain('play');
  });

  it('reorders via the keyboard-operable move control (FR-004/FR-005)', async () => {
    const user = userEvent.setup();
    render(<CustomizeToolbar />);
    await user.click(screen.getByRole('button', { name: /move play down/i }));
    expect(useToolbarStore.getState().shown.slice(0, 2)).toEqual(['stop', 'play']);
  });

  it('resets to default after confirm (FR-014)', async () => {
    const user = userEvent.setup();
    useToolbarStore.getState().addButton('save');
    render(<CustomizeToolbar />);
    await user.click(screen.getByRole('button', { name: /^reset to default$/i }));
    // a confirmation appears; confirming performs the reset
    expect(screen.getByRole('alert')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /^reset to default$/i }));
    expect(useToolbarStore.getState().shown).not.toContain('save');
  });
});
