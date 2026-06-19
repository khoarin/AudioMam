import { beforeEach, describe, expect, it } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ThemeToggle } from '@features/theme/ThemeToggle';
import { useApplyTheme } from '@features/theme/useApplyTheme';
import { useThemeStore } from '@features/theme/themeStore';
import { renderWithProviders } from '../test-utils';
import { expectNoA11yViolations } from '../a11y/axe-helper';

// Real wiring: the root applies the theme; the toggle only sets the preference. Rendering both lets
// us assert the toggle→apply integration (the uniformity guarantee: one attribute drives all tokens).
function Harness() {
  useApplyTheme();
  return <ThemeToggle />;
}

describe('ThemeToggle', () => {
  beforeEach(() => {
    localStorage.clear();
    useThemeStore.setState({ preference: undefined });
    document.documentElement.dataset.theme = 'light';
  });

  it('toggles <html data-theme> light↔dark (one attribute drives every semantic token)', async () => {
    const user = userEvent.setup();
    renderWithProviders(<Harness />);

    await user.click(screen.getByRole('button', { name: /theme/i }));
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(useThemeStore.getState().preference).toBe('dark');

    await user.click(screen.getByRole('button', { name: /theme/i }));
    expect(document.documentElement.dataset.theme).toBe('light');
    expect(useThemeStore.getState().preference).toBe('light');
  });

  it('exposes pressed state and is keyboard operable', async () => {
    const user = userEvent.setup();
    renderWithProviders(<Harness />);
    const button = screen.getByRole('button', { name: /theme/i });

    await user.tab();
    expect(button).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(button).toHaveAttribute('aria-pressed', 'true');
  });

  it('has no accessibility violations', async () => {
    const { container } = renderWithProviders(<ThemeToggle />);
    await expectNoA11yViolations(container);
  });
});
