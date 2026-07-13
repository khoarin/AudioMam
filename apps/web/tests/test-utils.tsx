import type { ReactElement, ReactNode } from 'react';
import { render } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { TooltipProvider } from '@components/ui/tooltip';

function newQueryClient() {
  return new QueryClient({ defaultOptions: { queries: { retry: false } } });
}

/**
 * Render a component with the providers it needs: a fresh QueryClient, a MemoryRouter (so components
 * that use router hooks like `useNavigate`/`<Link>` work), and a TooltipProvider (mirroring the app's
 * `AppProviders`, so components with hover tooltips render). Use `renderWithClient` instead for tests
 * that mount their own router (e.g. a `RouterProvider` with a memory router).
 */
export function renderWithProviders(ui: ReactElement) {
  const queryClient = newQueryClient();
  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={queryClient}>
        <MemoryRouter>
          <TooltipProvider>{children}</TooltipProvider>
        </MemoryRouter>
      </QueryClientProvider>
    );
  }
  return render(ui, { wrapper: Wrapper });
}

/** Render with the QueryClient only (no router) — for tests that supply their own RouterProvider. */
export function renderWithClient(ui: ReactElement) {
  const queryClient = newQueryClient();
  function Wrapper({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
  }
  return render(ui, { wrapper: Wrapper });
}

export type ThemeName = 'light' | 'dark';

/**
 * Render a component under a given theme by setting `<html data-theme>` (the attribute strategy the
 * design tokens switch on). Use to assert components are theme-aware in both light and dark.
 */
export function renderWithTheme(ui: ReactElement, { theme = 'light' }: { theme?: ThemeName } = {}) {
  document.documentElement.dataset.theme = theme;
  return renderWithProviders(ui);
}
