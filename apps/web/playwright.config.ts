import { defineConfig } from '@playwright/test';

// E2E for the authenticated sample-operation path (US1). Requires the API running and reachable
// via the Vite dev-server proxy (or VITE_API_BASE). Run: pnpm exec playwright install && pnpm e2e
export default defineConfig({
  testDir: './e2e',
  use: { baseURL: 'http://localhost:5173' },
  webServer: {
    command: 'pnpm dev',
    url: 'http://localhost:5173',
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
