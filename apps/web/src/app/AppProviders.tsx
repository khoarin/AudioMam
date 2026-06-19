import type { ReactNode } from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { ErrorBoundary } from 'react-error-boundary';
import { useTranslation } from 'react-i18next';
import { TooltipProvider } from '@components/ui/tooltip';
import { Toaster } from '@components/ui/sonner';
import { queryClient } from '@lib/queryClient';

function Fallback() {
  const { t } = useTranslation();
  return (
    <div role="alert" className="text-destructive p-4">
      {t('errors.unknown')}
    </div>
  );
}

/** Root providers: server-state (TanStack Query) + render-error boundary + tooltips + toasts (§I, §III). */
export function AppProviders({ children }: { children: ReactNode }) {
  return (
    <ErrorBoundary FallbackComponent={Fallback}>
      <QueryClientProvider client={queryClient}>
        <TooltipProvider>{children}</TooltipProvider>
        <Toaster />
      </QueryClientProvider>
    </ErrorBoundary>
  );
}
