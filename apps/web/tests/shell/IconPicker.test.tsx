import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { IconPicker } from '@features/shell/IconPicker';
import { useToolbarStore } from '@features/shell/toolbarStore';

vi.mock('@features/shell/announce', () => ({ announce: vi.fn() }));

/**
 * Icon picker (Sprint 6, FR-006/Q1/FR-012). Picks from the built-in set only (no upload); selecting sets
 * the override, dismissing changes nothing.
 */
describe('IconPicker', () => {
  beforeEach(() => {
    localStorage.clear();
    useToolbarStore.getState().resetToDefault();
  });

  it('opens a menu of the built-in icon set with no upload control (FR-006)', async () => {
    const user = userEvent.setup();
    render(<IconPicker commandId="play" />);
    await user.click(screen.getByRole('button', { name: /change play icon/i }));
    expect(await screen.findByRole('menuitem', { name: 'Star' })).toBeInTheDocument();
    // No custom-image upload anywhere.
    expect(document.querySelector('input[type="file"]')).toBeNull();
    expect(screen.queryByRole('button', { name: /upload/i })).toBeNull();
  });

  it('selecting an icon sets the override (FR-006)', async () => {
    const user = userEvent.setup();
    render(<IconPicker commandId="play" />);
    await user.click(screen.getByRole('button', { name: /change play icon/i }));
    await user.click(await screen.findByRole('menuitem', { name: 'Star' }));
    expect(useToolbarStore.getState().iconOverrides.play).toBe('star');
  });

  it('dismissing without selecting leaves the icon unchanged', async () => {
    const user = userEvent.setup();
    render(<IconPicker commandId="play" />);
    await user.click(screen.getByRole('button', { name: /change play icon/i }));
    await screen.findByRole('menuitem', { name: 'Star' });
    await user.keyboard('{Escape}');
    expect(useToolbarStore.getState().iconOverrides.play).toBeUndefined();
  });
});
