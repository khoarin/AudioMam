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
  http.get(`${base}/sample`, () =>
    HttpResponse.json({
      value: 'pong',
      generatedAt: '1970-01-01T00:00:00.000Z',
      correlationId: 'test-correlation',
    }),
  ),
];
