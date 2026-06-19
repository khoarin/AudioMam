import { screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import i18n from '@i18n';
import App from '@/App';
import { renderWithProviders } from './test-utils';

afterEach(async () => {
  await i18n.changeLanguage('en');
});

describe('localization (front-end only, English + Vietnamese)', () => {
  it('renders English by default', async () => {
    renderWithProviders(<App />);
    // The app probes the session on load (async), then shows the sign-in form when unauthenticated.
    expect(await screen.findByRole('button', { name: 'Sign in' })).toBeInTheDocument();
  });

  it('switches to Vietnamese and renders diacritics intact', async () => {
    renderWithProviders(<App />);
    await i18n.changeLanguage('vi');
    // "Đăng nhập" exercises Vietnamese diacritics round-tripping through the UI.
    expect(await screen.findByRole('button', { name: 'Đăng nhập' })).toBeInTheDocument();
  });
});
