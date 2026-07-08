import { beforeEach, describe, expect, it } from 'vitest';
import { http, HttpResponse } from 'msw';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithProviders } from '../../test-utils';
import { server } from '@/mocks/server';
import { resetWorkspaceMocks } from '@/mocks/handlers';
import type { WorkspaceUiState } from '@lib/apiClient';
import { BrowserPanel } from '@features/catalog/browser/BrowserPanel';
import { useSelectedFolderStore } from '@features/catalog/browser/selectedFolderStore';

// Sprint 9 / spec 015 US1 (T016): the browser display mode persists through the workspaces ui-state
// endpoint. The PUT replaces the WHOLE state, so persisting the mode must read-modify-write —
// preserving activeWorkspaceId/activeIsBuiltin exactly as the server last reported them.
describe('browser display-mode persistence (ui-state)', () => {
  beforeEach(() => {
    resetWorkspaceMocks();
    useSelectedFolderStore.setState({ selectedFolder: null });
  });

  it('defaults to detail when the persisted browserDisplayMode is null', async () => {
    resetWorkspaceMocks({
      uiState: { activeWorkspaceId: null, activeIsBuiltin: false, browserDisplayMode: null },
    });
    renderWithProviders(<BrowserPanel />);

    const detail = await screen.findByRole('radio', { name: 'Detail' });
    await waitFor(() => expect(detail).toHaveAttribute('aria-checked', 'true'));
    expect(screen.getByRole('radio', { name: 'Mosaic' })).toHaveAttribute('aria-checked', 'false');
    expect(screen.getByRole('radio', { name: 'Snippet' })).toHaveAttribute('aria-checked', 'false');
  });

  it('restores the persisted mode on mount', async () => {
    resetWorkspaceMocks({
      uiState: { activeWorkspaceId: null, activeIsBuiltin: true, browserDisplayMode: 'mosaic' },
    });
    renderWithProviders(<BrowserPanel />);

    await waitFor(() =>
      expect(screen.getByRole('radio', { name: 'Mosaic' })).toHaveAttribute('aria-checked', 'true'),
    );
    expect(screen.getByRole('radio', { name: 'Detail' })).toHaveAttribute('aria-checked', 'false');
  });

  it('PUTs the whole ui-state on change, preserving activeWorkspaceId/activeIsBuiltin', async () => {
    resetWorkspaceMocks({
      uiState: { activeWorkspaceId: null, activeIsBuiltin: true, browserDisplayMode: 'mosaic' },
    });
    let putBody: WorkspaceUiState | null = null;
    server.use(
      http.put('http://localhost/api/workspaces/ui-state', async ({ request }) => {
        putBody = (await request.json()) as WorkspaceUiState;
        return new HttpResponse(null, { status: 204 });
      }),
    );

    const user = userEvent.setup();
    renderWithProviders(<BrowserPanel />);

    // Wait for the persisted state to load (mosaic checked) so the read half of the
    // read-modify-write sees the server-reported pointer.
    const snippet = await screen.findByRole('radio', { name: 'Snippet' });
    await waitFor(() =>
      expect(screen.getByRole('radio', { name: 'Mosaic' })).toHaveAttribute('aria-checked', 'true'),
    );

    await user.click(snippet);

    // Optimistic: the switcher reflects the new mode immediately.
    expect(snippet).toHaveAttribute('aria-checked', 'true');
    await waitFor(() =>
      expect(putBody).toEqual({
        activeWorkspaceId: null,
        activeIsBuiltin: true,
        browserDisplayMode: 'snippet',
      }),
    );
  });
});
