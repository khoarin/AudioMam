import '@testing-library/jest-dom';
import '@i18n'; // initialize i18next so components render real (en) strings in tests
import { afterAll, afterEach, beforeAll, vi } from 'vitest';
import { server } from '@/mocks/server';

// Make the API client build absolute URLs so the node fetch + MSW can intercept them.
vi.stubEnv('VITE_API_BASE', 'http://localhost/api');

// jsdom has no matchMedia — provide a controllable mock. Default: OS prefers light (matches=false).
// Tests that exercise OS-dark override globalThis.matchMedia for that case.
if (!globalThis.matchMedia) {
  globalThis.matchMedia = (query: string) =>
    ({
      matches: false,
      media: query,
      onchange: null,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
    }) as unknown as MediaQueryList;
}

// Radix primitives (dialog/dropdown/tooltip) rely on a few DOM APIs jsdom does not implement.
if (!globalThis.ResizeObserver) {
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
}
if (!Element.prototype.scrollIntoView) Element.prototype.scrollIntoView = () => {};
// React Router's <ScrollRestoration> calls window.scrollTo, which jsdom leaves unimplemented.
globalThis.scrollTo = (() => {}) as typeof globalThis.scrollTo;
if (!Element.prototype.hasPointerCapture) Element.prototype.hasPointerCapture = () => false;
if (!Element.prototype.releasePointerCapture) Element.prototype.releasePointerCapture = () => {};

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => {
  server.resetHandlers();
  // Reset theme side effects so tests stay isolated.
  localStorage.clear();
  delete document.documentElement.dataset.theme;
});
afterAll(() => server.close());
