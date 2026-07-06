/* eslint-disable react-refresh/only-export-components --
   This is the route-configuration module (it exports `routes`/`router`, not a fast-refreshable
   component); the lazy route components belong here alongside the route tree. */
import { lazy } from 'react';
import { createBrowserRouter, Navigate, type RouteObject } from 'react-router-dom';
import { RootLayout } from './RootLayout';
import { RouteError } from './RouteError';
import { ProtectedLayout } from './ProtectedLayout';
import { NotFound } from './NotFound';

// Code-split the heavy leaf routes (the workspace shell, sign-in) into their own chunks — §V/§XVI.
// They suspend to the RootLayout's <Suspense> fallback while loading. The small layouts and the 404
// stay eager (always needed / trivial).
const WorkspaceShell = lazy(() =>
  import('@features/shell/WorkspaceShell').then((m) => ({ default: m.WorkspaceShell })),
);
const SignInRoute = lazy(() =>
  import('@features/auth/SignInRoute').then((m) => ({ default: m.SignInRoute })),
);

/**
 * Centralized route tree (§XVI). A root layout (Suspense + scroll restoration + error boundary) wraps
 * the public sign-in route and an auth-guarded layout whose only post-login surface is the single
 * workspace shell (`/`). The former `/folders` management route is retired (FR-012) and redirects to
 * the shell so old bookmarks stay graceful. Exported separately from the browser router so tests can
 * drive the same routes with a memory router.
 */
export const routes: RouteObject[] = [
  {
    element: <RootLayout />,
    errorElement: <RouteError />,
    children: [
      { path: '/sign-in', element: <SignInRoute /> },
      {
        element: <ProtectedLayout />,
        children: [
          { index: true, element: <WorkspaceShell /> },
          // Retired surface (FR-012): the standalone folder/management route now redirects to the
          // single shell. The folder tree returns as the shell's left panel in a later sprint.
          { path: 'folders/*', element: <Navigate to="/" replace /> },
        ],
      },
      { path: '*', element: <NotFound /> },
    ],
  },
];

export const router = createBrowserRouter(routes);
