import { describe, expect, it } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { RouterProvider, createMemoryRouter } from 'react-router-dom';
import { renderWithClient } from '../test-utils';
import { server } from '@/mocks/server';
import { AccountMenu } from '@features/editor/AccountMenu';

// SC-009/SC-010: the account menu carries functional Sign out + Folder management (→ /folders).
function renderAccountMenu() {
  const router = createMemoryRouter(
    [
      { path: '/', element: <AccountMenu /> },
      { path: '/folders', element: <div>folders route</div> },
    ],
    { initialEntries: ['/'] },
  );
  return renderWithClient(<RouterProvider router={router} />);
}

describe('AccountMenu', () => {
  it('Folder management navigates to the folder view', async () => {
    const user = userEvent.setup();
    renderAccountMenu();

    await user.click(screen.getByRole('button', { name: /account menu/i }));
    await user.click(await screen.findByRole('menuitem', { name: /folder management/i }));

    expect(await screen.findByText('folders route')).toBeInTheDocument();
  });

  it('Sign out calls the logout endpoint', async () => {
    const user = userEvent.setup();
    let loggedOut = false;
    server.use(
      http.post('http://localhost/api/auth/logout', () => {
        loggedOut = true;
        return new HttpResponse(null, { status: 204 });
      }),
    );
    renderAccountMenu();

    await user.click(screen.getByRole('button', { name: /account menu/i }));
    await user.click(await screen.findByRole('menuitem', { name: /sign out/i }));

    await waitFor(() => expect(loggedOut).toBe(true));
  });
});
