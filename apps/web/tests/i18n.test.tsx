import { render, screen } from '@testing-library/react';
import { describe, expect, it, afterEach } from 'vitest';
import i18n from '../src/i18n';
import App from '../src/App';

afterEach(async () => {
  await i18n.changeLanguage('en');
});

describe('localization (front-end only, English + Vietnamese)', () => {
  it('renders English by default', () => {
    render(<App />);
    expect(screen.getByText('Sign in')).toBeInTheDocument();
  });

  it('switches to Vietnamese and renders diacritics intact', async () => {
    render(<App />);
    await i18n.changeLanguage('vi');
    // "Đăng nhập" exercises Vietnamese diacritics round-tripping through the UI.
    expect(await screen.findByText('Đăng nhập')).toBeInTheDocument();
  });
});
