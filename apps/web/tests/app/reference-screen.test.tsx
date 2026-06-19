import { beforeEach, describe, expect, it } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ReferenceScreen } from '@app/ReferenceScreen';
import { useApplyTheme } from '@features/theme/useApplyTheme';
import { useThemeStore } from '@features/theme/themeStore';
import { renderWithProviders } from '../test-utils';

function Harness() {
  useApplyTheme();
  return <ReferenceScreen />;
}

describe('ReferenceScreen (US3a)', () => {
  beforeEach(() => {
    localStorage.clear();
    useThemeStore.setState({ preference: undefined });
    document.documentElement.dataset.theme = 'light';
  });

  it('composes the screen from shared components (header, nav, tabs, panels)', () => {
    renderWithProviders(<ReferenceScreen />);
    expect(screen.getByText('AudioMam')).toBeInTheDocument(); // app shell header
    expect(screen.getByRole('navigation', { name: /navigation/i })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /panels/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /theme/i })).toBeInTheDocument();
  });

  it('applies the theme uniformly when toggled (one attribute drives the whole screen)', async () => {
    const user = userEvent.setup();
    renderWithProviders(<Harness />);
    await user.click(screen.getByRole('button', { name: /theme/i }));
    expect(document.documentElement.dataset.theme).toBe('dark');
  });
});
