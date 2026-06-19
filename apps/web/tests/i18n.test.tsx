import { screen } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import i18n from '@i18n';
import App from '@/App';
import { renderWithClient } from './test-utils';

// Warm the lazily code-split sign-in route chunk so it resolves from cache within the findBy timeout.
beforeAll(async () => {
  await import('@features/auth/SignInRoute');
});

afterEach(async () => {
  await i18n.changeLanguage('en');
});

describe('localization (front-end only, English + Vietnamese)', () => {
  it('renders English by default', async () => {
    renderWithClient(<App />);
    // The app probes the session on load (async), then shows the sign-in form when unauthenticated.
    expect(await screen.findByRole('button', { name: 'Sign in' })).toBeInTheDocument();
  });

  it('switches to Vietnamese and renders diacritics intact', async () => {
    renderWithClient(<App />);
    await i18n.changeLanguage('vi');
    // "Đăng nhập" exercises Vietnamese diacritics round-tripping through the UI.
    expect(await screen.findByRole('button', { name: 'Đăng nhập' })).toBeInTheDocument();
  });
});
