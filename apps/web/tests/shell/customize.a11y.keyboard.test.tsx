import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { server } from '@/mocks/server';
import { renderWithProviders } from '../test-utils';
import { Toolbar } from '@features/shell/Toolbar';
import { useToolbarStore } from '@features/shell/toolbarStore';
import { useCustomizeStore } from '@features/shell/customizeStore';

vi.mock('@features/shell/announce', () => ({ announce: vi.fn() }));

const flagOn = http.get('http://localhost/api/features', () =>
  HttpResponse.json([{ name: 'ToolbarCustomization', enabled: true }]),
);

/**
 * Keyboard & assistive-tech behavior of the customize flow (Sprint 6, US4 / FR-012). The dialog traps
 * focus and returns it to the trigger; its controls are keyboard-operable.
 */
describe('Customize toolbar — keyboard & focus', () => {
  beforeEach(() => {
    localStorage.clear();
    useToolbarStore.getState().resetToDefault();
    useCustomizeStore.getState().setOpen(false);
    server.use(flagOn);
  });

  // Focus TRAP (focus moves into the dialog) and Escape-to-close are asserted here; the precise
  // focus-RETURN-to-trigger restoration is verified against a real browser in the Playwright e2e
  // (jsdom does not reliably restore focus across portals — the project's RTL-vs-Playwright split).
  it('moves focus into the dialog on open and closes on Escape', async () => {
    const user = userEvent.setup();
    renderWithProviders(<Toolbar />);
    const trigger = await screen.findByRole('button', { name: /customize toolbar/i }, { timeout: 5000 });
    trigger.focus();
    await user.click(trigger);

    const dialog = await screen.findByRole('dialog', { name: /customize toolbar/i });
    expect(dialog).toContainElement(document.activeElement as HTMLElement);

    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('add is operable by keyboard (focus + Enter)', async () => {
    const user = userEvent.setup();
    renderWithProviders(<Toolbar />);
    await user.click(await screen.findByRole('button', { name: /customize toolbar/i }, { timeout: 5000 }));
    const add = await screen.findByRole('button', { name: /add save/i });
    add.focus();
    await user.keyboard('{Enter}');
    expect(useToolbarStore.getState().shown).toContain('save');
  });
});
