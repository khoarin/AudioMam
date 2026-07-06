import { defineConfig } from '@playwright/test';

// E2E for the authenticated shell. Requires the API running and reachable via the Vite dev-server
// proxy (or VITE_API_BASE). Run: pnpm exec playwright install && pnpm e2e
// E2E_PORT overrides the dev-server port when 5173 is taken by another local service.
const port = process.env.E2E_PORT ?? '5173';

export default defineConfig({
  testDir: './e2e',
  // Workspaces (013) made layout state SERVER-side for the single dev user — parallel workers
  // would stomp each other's workspaces/ui-state, so the suite runs serially, and every run
  // starts from a purged server state (see global-setup.ts).
  workers: 1,
  globalSetup: './e2e/global-setup.ts',
  use: { baseURL: `http://localhost:${port}` },
  webServer: {
    command: `pnpm dev --port ${port} --strictPort`,
    url: `http://localhost:${port}`,
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
