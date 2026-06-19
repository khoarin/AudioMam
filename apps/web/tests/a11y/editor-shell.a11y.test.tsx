import { afterEach, describe, it } from 'vitest';
import { renderWithProviders, type ThemeName } from '../test-utils';
import { expectNoA11yViolations } from './axe-helper';
import { useThemeStore } from '@features/theme/themeStore';
import { EditorApp } from '@features/editor/EditorApp';

// SC-006: roles/labels/names/ARIA audit of the editor surface in BOTH themes. Contrast is verified
// against real paint by the Playwright @axe-core audit (jsdom cannot compute color-contrast).
describe.each<ThemeName>(['light', 'dark'])('editor shell a11y (%s theme)', (theme) => {
  afterEach(() => useThemeStore.setState({ preference: undefined }));

  it('has no accessibility violations', async () => {
    // The editor wraps itself in a data-theme scope; drive it via the explicit preference.
    useThemeStore.setState({ preference: theme });
    const { container } = renderWithProviders(<EditorApp />);
    await expectNoA11yViolations(container);
  });
});
