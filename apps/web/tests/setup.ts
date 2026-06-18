import '@testing-library/jest-dom';
import '../src/i18n'; // initialize i18next so components render real (en) strings in tests
import { afterAll, afterEach, beforeAll, vi } from 'vitest';
import { server } from '../src/mocks/server';

// Make the API client build absolute URLs so the node fetch + MSW can intercept them.
vi.stubEnv('VITE_API_BASE', 'http://localhost/api');

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());
