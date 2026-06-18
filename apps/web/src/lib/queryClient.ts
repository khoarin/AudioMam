import { QueryClient } from '@tanstack/react-query';

/** Single QueryClient for the app (TanStack Query is the only server-state store). */
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: { staleTime: 30_000, retry: 1 },
  },
});
