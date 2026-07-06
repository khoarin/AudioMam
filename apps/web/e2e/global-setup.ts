import { request } from '@playwright/test';

/**
 * Run-level hygiene: workspaces (013) made layout state SERVER-side, so a leftover workspace /
 * last-active pointer from a previous run would be applied by the sign-in bootstrap and change the
 * start arrangement of every legacy suite. Purge once per run, straight against the API (not the
 * Vite proxy, so this never depends on the web server). The workspaces suite additionally purges
 * per test; it also runs alphabetically last, so it cannot pollute the other suites within a run.
 */
export default async function globalSetup(): Promise<void> {
  const api = process.env.E2E_API_URL ?? 'http://localhost:5080';
  const context = await request.newContext({ baseURL: api });
  try {
    const login = await context.post('/api/auth/login', {
      data: { username: 'admin', password: process.env.E2E_PASSWORD ?? 'ChangeMe!Sprint0' },
    });
    if (!login.ok()) throw new Error(`global-setup: API login failed (${login.status()})`);

    const list = (await (await context.get('/api/workspaces')).json()) as Array<{ id: string }>;
    for (const workspace of list) await context.delete(`/api/workspaces/${workspace.id}`);
    await context.put('/api/workspaces/ui-state', {
      data: { activeWorkspaceId: null, activeIsBuiltin: false },
    });
  } finally {
    await context.dispose();
  }
}
