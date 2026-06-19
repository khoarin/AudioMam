import { http, HttpResponse } from 'msw';

const base = 'http://localhost/api';

/** Network-boundary mocks mirroring the OpenAPI contract (docs/api). */
export const handlers = [
  http.post(`${base}/auth/login`, async ({ request }) => {
    const body = (await request.json()) as { username?: string; password?: string };
    if (body.username === 'admin' && body.password === 'pw-test') {
      return new HttpResponse(null, { status: 204 });
    }
    return HttpResponse.json(
      { title: 'Invalid credentials.', status: 401, code: 'auth.invalid_credentials' },
      { status: 401 },
    );
  }),
  http.post(`${base}/auth/logout`, () => new HttpResponse(null, { status: 204 })),
  // Default: no active session (tests that need an authenticated App override this).
  http.get(`${base}/auth/session`, () => new HttpResponse(null, { status: 401 })),
  http.get(`${base}/sample`, () =>
    HttpResponse.json({
      value: 'pong',
      generatedAt: '1970-01-01T00:00:00.000Z',
      correlationId: 'test-correlation',
    }),
  ),

  // Runtime feature flags (GET /features). Editor defaults off here; editor-on tests override this.
  http.get(`${base}/features`, () =>
    HttpResponse.json([
      { name: 'SampleBanner', enabled: false },
      { name: 'Catalog', enabled: true },
      { name: 'Editor', enabled: false },
    ]),
  ),

  // --- Catalog folder tree (Sprint 3). A tiny in-memory tree; tests override per scenario. ---
  http.get(`${base}/folders`, () =>
    HttpResponse.json([
      { id: 'root-1', name: 'Newsroom', parentId: null, ownerId: 'u1', isPersonal: false },
      { id: 'root-2', name: 'Bản tin', parentId: null, ownerId: 'u1', isPersonal: false },
    ]),
  ),
  http.get(`${base}/folders/:id/contents`, ({ params }) => {
    const children =
      params.id === 'root-1'
        ? [{ id: 'child-1', name: 'Sports', parentId: 'root-1', ownerId: 'u1', isPersonal: false }]
        : [];
    return HttpResponse.json({ folders: children, files: [] });
  }),
  http.post(`${base}/folders`, async ({ request }) => {
    const body = (await request.json()) as { name: string; parentId?: string | null };
    return HttpResponse.json(
      {
        id: 'new-folder',
        name: body.name,
        parentId: body.parentId ?? null,
        ownerId: 'u1',
        isPersonal: false,
      },
      { status: 201 },
    );
  }),
  http.patch(`${base}/folders/:id`, async ({ params, request }) => {
    const body = (await request.json()) as { name: string };
    return HttpResponse.json({
      id: params.id,
      name: body.name,
      parentId: null,
      ownerId: 'u1',
      isPersonal: false,
    });
  }),
  http.delete(`${base}/folders/:id`, () => new HttpResponse(null, { status: 204 })),
];
