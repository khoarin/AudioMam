import { useTranslation } from 'react-i18next';
import { AppBar } from './AppBar';
import { Toolbar } from './Toolbar';
import { StatusBar } from './StatusBar';
import { WorkspaceDock } from './WorkspaceDock';
import { useActiveWorkspace } from './workspaces/useActiveWorkspace';

/**
 * The single primary post–sign-in workspace shell (FR-001/FR-012): a two-tier header (app bar +
 * toolbar), a main area hosting the four named dock regions inside the Dockview engine, and a footer
 * status bar — arranged like `docs/mockup/edit-page.html`. The header, toolbar and status bar stay
 * bespoke and OUTSIDE the engine (FR-019); the engine governs only the main dock area, where panels
 * render as placeholders except the center Editor panel (reused mock when the `Editor` flag is on,
 * FR-015). Resize / show-hide / collapse are wired on top of the engine (Sprint 3, US1–US3).
 *
 * The shell sets no `data-theme` of its own — it inherits the global theme on `<html>` so light/dark
 * switches uniformly across the whole surface (FR-007). It stays coherent at ≥1024px and scrolls
 * below that width (FR-011/FR-015) via a min-width container.
 */
export function WorkspaceShell() {
  const { t } = useTranslation();
  // Sign-in/reload bootstrap: applies last-active → designated default → built-in (US2/FR-007).
  useActiveWorkspace();

  return (
    <div
      data-slot="workspace-shell"
      // min-w-5xl = 64rem = 1024px: below the minimum width the shell scrolls, not reflows (FR-011).
      className="bg-background text-foreground flex h-screen min-w-5xl flex-col overflow-auto"
    >
      <header data-slot="app-header" className="flex shrink-0 flex-col">
        <AppBar />
        <Toolbar />
      </header>

      <main aria-label={t('shell.appLabel')} className="flex min-h-0 flex-1 flex-col">
        <WorkspaceDock />
      </main>

      <StatusBar />
    </div>
  );
}
