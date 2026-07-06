import { beforeAll, describe, expect, it } from 'vitest';
import { screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { RouterProvider, createMemoryRouter } from 'react-router-dom';
import { renderWithClient } from '../test-utils';
import { server } from '@/mocks/server';
import { routes } from '@app/router';

// Warm the lazily code-split route chunks so React.lazy resolves from cache within the default
// findBy timeout (otherwise the first-time dynamic import races the assertion).
beforeAll(async () => {
  await Promise.all([
    import('@features/shell/WorkspaceShell'),
    import('@features/auth/SignInRoute'),
  ]);
});

const authed = () =>
  http.get('http://localhost/api/auth/session', () => new HttpResponse(null, { status: 204 }));
const unauthed = () =>
  http.get('http://localhost/api/auth/session', () => new HttpResponse(null, { status: 401 }));
const features = (editor: boolean) =>
  http.get('http://localhost/api/features', () =>
    HttpResponse.json([
      { name: 'Catalog', enabled: true },
      { name: 'Editor', enabled: editor },
    ]),
  );

function renderAt(initialEntries: string[]) {
  const router = createMemoryRouter(routes, { initialEntries });
  return renderWithClient(<RouterProvider router={router} />);
}

describe('app routing', () => {
  it('authenticated: "/" is the single workspace shell', async () => {
    server.use(authed(), features(false));
    renderAt(['/']);
    // The shell is a lazily code-split route; allow headroom over the default 1s under load.
    expect(await screen.findByRole('main', { name: /workspace/i }, { timeout: 4000 })).toBeInTheDocument();
    // The Dockview-hosted dock rendered its panels (folder tree placeholder in the left region).
    expect(screen.getByRole('region', { name: 'Folders' })).toBeInTheDocument();
  });

  it('the retired /folders route redirects to the shell', async () => {
    server.use(authed(), features(false));
    renderAt(['/folders']);
    expect(await screen.findByRole('main', { name: /workspace/i }, { timeout: 4000 })).toBeInTheDocument();
  });

  it('unauthenticated: a protected route redirects to /sign-in', async () => {
    server.use(unauthed(), features(true));
    renderAt(['/']);
    expect(await screen.findByRole('button', { name: /sign in/i })).toBeInTheDocument();
  });

  it('renders a 404 for an unknown path', async () => {
    server.use(authed(), features(true));
    renderAt(['/does-not-exist']);
    expect(await screen.findByText(/page not found/i)).toBeInTheDocument();
  });
});
