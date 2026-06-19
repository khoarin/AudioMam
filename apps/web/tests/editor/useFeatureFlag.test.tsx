import type { ReactNode } from 'react';
import { renderHook, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { server } from '@/mocks/server';
import { useFeatureFlag } from '@features/featureFlags/useFeatureFlag';

const featuresUrl = 'http://localhost/api/features';

function wrapper({ children }: { children: ReactNode }) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
}

describe('useFeatureFlag', () => {
  it('reads an enabled flag from GET /features', async () => {
    server.use(http.get(featuresUrl, () => HttpResponse.json([{ name: 'Editor', enabled: true }])));
    const { result } = renderHook(() => useFeatureFlag('Editor'), { wrapper });
    await waitFor(() => expect(result.current.enabled).toBe(true));
  });

  it('treats a disabled flag as off', async () => {
    server.use(http.get(featuresUrl, () => HttpResponse.json([{ name: 'Editor', enabled: false }])));
    const { result } = renderHook(() => useFeatureFlag('Editor'), { wrapper });
    await waitFor(() => expect(result.current.isPending).toBe(false));
    expect(result.current.enabled).toBe(false);
  });

  it('treats an absent flag as off', async () => {
    server.use(http.get(featuresUrl, () => HttpResponse.json([{ name: 'Catalog', enabled: true }])));
    const { result } = renderHook(() => useFeatureFlag('Editor'), { wrapper });
    await waitFor(() => expect(result.current.isPending).toBe(false));
    expect(result.current.enabled).toBe(false);
  });
});
