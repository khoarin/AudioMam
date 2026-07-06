import { describe, expect, it } from 'vitest';
import { renderWithTheme } from '../test-utils';
import { WorkspaceShell } from '@features/shell/WorkspaceShell';

// US1 / SC-003 / FR-007: the shell sets no data-theme of its own — it inherits the global theme on
// <html>, so light/dark switches uniformly across the whole surface using semantic tokens.
describe('WorkspaceShell theme uniformity', () => {
  it.each(['light', 'dark'] as const)(
    'inherits the global %s theme (no local override) and uses semantic tokens',
    (theme) => {
      const { container } = renderWithTheme(<WorkspaceShell />, { theme });
      const root = container.querySelector('[data-slot="workspace-shell"]');

      expect(root).toBeTruthy();
      expect(root).not.toHaveAttribute('data-theme');
      expect(root?.className).toMatch(/bg-background/);
      expect(document.documentElement.dataset.theme).toBe(theme);
    },
  );
});
