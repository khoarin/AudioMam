import { describe, expect, it } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { renderWithProviders } from '../test-utils';
import { server } from '@/mocks/server';
import { AccountMenu } from '@features/editor/panels/AccountMenu';

// The account menu carries a functional Sign out. The former "Folder management" item was removed
// when the standalone /folders route was retired in favor of the single workspace shell (FR-012).
describe('AccountMenu', () => {
  it('Sign out calls the logout endpoint', async () => {
    const user = userEvent.setup();
    let loggedOut = false;
    server.use(
      http.post('http://localhost/api/auth/logout', () => {
        loggedOut = true;
        return new HttpResponse(null, { status: 204 });
      }),
    );
    renderWithProviders(<AccountMenu />);

    await user.click(screen.getByRole('button', { name: /account menu/i }));
    await user.click(await screen.findByRole('menuitem', { name: /sign out/i }));

    await waitFor(() => expect(loggedOut).toBe(true));
  });

  it('no longer offers a Folder management item (route retired)', async () => {
    const user = userEvent.setup();
    renderWithProviders(<AccountMenu />);

    await user.click(screen.getByRole('button', { name: /account menu/i }));
    expect(screen.queryByRole('menuitem', { name: /folder management/i })).not.toBeInTheDocument();
  });
});
