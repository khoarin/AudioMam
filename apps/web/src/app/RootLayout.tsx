import { Suspense } from 'react';
import { Outlet, ScrollRestoration } from 'react-router-dom';
import { RouteFallback } from './RouteFallback';

/** Root layout route — renders the matched route behind a Suspense boundary (so lazily code-split
 *  route chunks show a fallback while loading, §V/§XVI) and restores scroll on navigation (§VI). */
export function RootLayout() {
  return (
    <>
      <Suspense fallback={<RouteFallback />}>
        <Outlet />
      </Suspense>
      <ScrollRestoration />
    </>
  );
}
