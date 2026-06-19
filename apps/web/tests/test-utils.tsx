import type { ReactElement, ReactNode } from 'react';
import { render } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

function createWrapper() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return function Wrapper({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
  };
}

/** Render a component with the providers it needs (fresh QueryClient per test). */
export function renderWithProviders(ui: ReactElement) {
  return render(ui, { wrapper: createWrapper() });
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
