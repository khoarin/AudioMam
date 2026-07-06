import { describe, expect, it } from 'vitest';
import { screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { renderWithProviders } from '../test-utils';
import { server } from '@/mocks/server';
import { WorkspaceShell } from '@features/shell/WorkspaceShell';

const features = (editor: boolean) =>
  http.get('http://localhost/api/features', () =>
    HttpResponse.json([
      { name: 'Catalog', enabled: true },
      { name: 'Editor', enabled: editor },
    ]),
  );

// US2 / FR-015: the center Editor panel is a plain placeholder by default; the reused mock content
// shows only when the Editor flag is on, with zero editor markup leaking when off.
describe('Editor panel feature flag', () => {
  it('flag off: plain placeholder, no editor mock markup', async () => {
    server.use(features(false));
    const { container } = renderWithProviders(<WorkspaceShell />);

    expect(await screen.findByRole('region', { name: 'Editor' })).toBeInTheDocument();
    expect(container.querySelector('[data-slot="editor-panel"]')).toBeNull();
    expect(screen.queryByRole('toolbar', { name: /transport/i })).not.toBeInTheDocument();
  });

  it('flag on: renders the reused mock editor content', async () => {
    server.use(features(true));
    const { container } = renderWithProviders(<WorkspaceShell />);

    expect(await screen.findByRole('toolbar', { name: /transport/i })).toBeInTheDocument();
    expect(container.querySelector('[data-slot="editor-panel"]')).toBeTruthy();
  });
});
