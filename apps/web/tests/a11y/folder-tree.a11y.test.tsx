import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithTheme, type ThemeName } from '../test-utils';
import { expectNoA11yViolations } from './axe-helper';
import { FolderTreePanel } from '@features/catalog/FolderTreePanel';

// Roles/labels/names/ARIA audit of the folder-tree UI in both themes (FR-012/FR-014/SC-007).
// Contrast (SC-004) is checked by the Playwright @axe-core audit against real paint (see e2e/).
describe.each<ThemeName>(['light', 'dark'])('folder tree a11y (%s theme)', (theme) => {
  it('has no accessibility violations once the tree and contents render', async () => {
    const user = userEvent.setup();
    const { container } = renderWithTheme(<FolderTreePanel />, { theme });

    // Open a folder so the contents region is also audited.
    await user.click(await screen.findByRole('treeitem', { name: /Newsroom/ }));
    await screen.findByRole('region', { name: /Newsroom/ });

    await expectNoA11yViolations(container);
  });
});
