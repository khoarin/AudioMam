import { afterEach, describe, it } from 'vitest';
import { http, HttpResponse } from 'msw';
import { screen } from '@testing-library/react';
import { renderWithTheme, type ThemeName } from '../test-utils';
import { expectNoA11yViolations } from './axe-helper';
import { server } from '@/mocks/server';
import { useThemeStore } from '@features/theme/themeStore';
import { useCustomizeStore } from '@features/shell/customizeStore';
import { useToolbarStore } from '@features/shell/toolbarStore';
import { WorkspaceShell } from '@features/shell/WorkspaceShell';

// US1 / SC-006: roles/labels/names/ARIA audit of the workspace shell in BOTH themes. Contrast is
// verified against real paint by the Playwright @axe-core audit (jsdom cannot compute color-contrast).
describe.each<ThemeName>(['light', 'dark'])('workspace shell a11y (%s theme)', (theme) => {
  afterEach(() => useThemeStore.setState({ preference: undefined }));

  it('has no accessibility violations', async () => {
    useThemeStore.setState({ preference: theme });
    const { container } = renderWithTheme(<WorkspaceShell />, { theme });
    await expectNoA11yViolations(container);
  });
});

// FR-011/FR-012: the functional menu bar, the customizable toolbar, and the open customize
// dialog audit cleanly in BOTH themes. The dialog portals to <body>, so audit document.body.
describe.each<ThemeName>(['light', 'dark'])('toolbar & menu customization a11y (%s theme)', (theme) => {
  afterEach(() => {
    useThemeStore.setState({ preference: undefined });
    useCustomizeStore.getState().setOpen(false);
    useToolbarStore.getState().resetToDefault();
  });

  it('has no accessibility violations with the customize dialog open', async () => {
    server.use(
      http.get('http://localhost/api/features', () =>
        HttpResponse.json([
          { name: 'ToolbarCustomization', enabled: true },
          { name: 'Catalog', enabled: true },
        ]),
      ),
    );
    useThemeStore.setState({ preference: theme });
    useCustomizeStore.getState().setOpen(true);
    renderWithTheme(<WorkspaceShell />, { theme });
    await screen.findByRole('dialog', { name: /customize toolbar/i }, { timeout: 5000 });
    await expectNoA11yViolations(document.body);
  });
});
