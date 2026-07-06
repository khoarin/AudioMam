/// <reference types="vitest/config" />
import path from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    // Path aliases — MUST mirror the `paths` in tsconfig(.app).json. Prefer these over deep relative
    // imports (`../../`). `@` is the catch-all src root (required by shadcn/ui); the granular aliases
    // below are preferred for first-party app code. See constitution-frontend.md §I.
    alias: {
      '@': path.resolve(import.meta.dirname, './src'),
      '@app': path.resolve(import.meta.dirname, './src/app'),
      '@components': path.resolve(import.meta.dirname, './src/components'),
      '@features': path.resolve(import.meta.dirname, './src/features'),
      '@lib': path.resolve(import.meta.dirname, './src/lib'),
      '@i18n': path.resolve(import.meta.dirname, './src/i18n'),
    },
  },
  server: {
    proxy: {
      // Forward API calls to the back-end (hybrid: same-origin in production).
      '/api': { target: 'http://localhost:5080', changeOrigin: true },
    },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: './tests/setup.ts',
    exclude: ['e2e/**', 'node_modules/**'],
    // Headroom over Testing Library's 5 s asyncUtilTimeout (tests/setup.ts) so a slow query under
    // full-suite parallel load fails on ITS assertion, not on Vitest's 5 s default test timeout.
    testTimeout: 15000,
  },
});
