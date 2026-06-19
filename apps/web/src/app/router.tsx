/* eslint-disable react-refresh/only-export-components --
   This is the route-configuration module (it exports `routes`/`router`, not a fast-refreshable
   component); the lazy route components belong here alongside the route tree. */
import { lazy } from 'react';
import { createBrowserRouter, type RouteObject } from 'react-router-dom';
import { RootLayout } from './RootLayout';
import { RouteError } from './RouteError';
import { ProtectedLayout } from './ProtectedLayout';
import { NotFound } from './NotFound';

// Code-split the heavy leaf routes (editor, folder view, sign-in) into their own chunks — §V/§XVI.
// They suspend to the RootLayout's <Suspense> fallback while loading. The small layouts and the 404
// stay eager (always needed / trivial).
const EditorHome = lazy(() => import('./EditorHome').then((m) => ({ default: m.EditorHome })));
const ManagementApp = lazy(() => import('./ManagementApp').then((m) => ({ default: m.ManagementApp })));
const SignInRoute = lazy(() =>
  import('@features/auth/SignInRoute').then((m) => ({ default: m.SignInRoute })),
);

/**
 * Centralized route tree (§XVI). A root layout (Suspense + scroll restoration + error boundary) wraps
 * the public sign-in route and an auth-guarded layout whose children are the post-login home (`/` →
 * editor when the flag is on, else the folder view) and the folder view (`/folders`). Exported
 * separately from the browser router so tests can drive the same routes with a memory router.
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
          { index: true, element: <EditorHome /> },
          { path: 'folders/*', element: <ManagementApp /> },
        ],
      },
      { path: '*', element: <NotFound /> },
    ],
  },
];

export const router = createBrowserRouter(routes);
