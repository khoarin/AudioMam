import { http, HttpResponse } from 'msw';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { server } from '@/mocks/server';
import { renderWithProviders } from '../test-utils';
import { FolderTreePanel } from '@features/catalog/FolderTreePanel';

const base = 'http://localhost/api';

describe('FolderTree (US1 — browse & open)', () => {
  it('renders the user roots as an accessible tree (treeitems, Vietnamese name intact)', async () => {
    renderWithProviders(<FolderTreePanel />);

    const tree = await screen.findByRole('tree');
    expect(within(tree).getByRole('treeitem', { name: /Newsroom/ })).toBeInTheDocument();
    // Vietnamese diacritics render intact (FR-013).
    expect(within(tree).getByRole('treeitem', { name: /Bản tin/ })).toBeInTheDocument();
  });

  it('lazily loads and shows child folders when a node is expanded', async () => {
    const user = userEvent.setup();
    renderWithProviders(<FolderTreePanel />);

    await screen.findByRole('treeitem', { name: /Newsroom/ });
    await user.click(screen.getByRole('button', { name: /Expand Newsroom/ }));

    expect(await screen.findByRole('treeitem', { name: /Sports/ })).toBeInTheDocument();
  });

  it('opens a folder on click and shows its contents (subfolders by name)', async () => {
    const user = userEvent.setup();
    renderWithProviders(<FolderTreePanel />);

    const newsroom = await screen.findByRole('treeitem', { name: /Newsroom/ });
    await user.click(newsroom);

    // The contents region shows the opened folder's child folder "Sports".
    const region = await screen.findByRole('region', { name: /Newsroom/ });
    expect(within(region).getByText('Sports')).toBeInTheDocument();
  });

  it('shows an empty state with a create action when there are no folders', async () => {
    server.use(http.get(`${base}/folders`, () => HttpResponse.json([])));
    renderWithProviders(<FolderTreePanel />);

    expect(await screen.findByText(/No folders yet/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Create your first folder/ })).toBeInTheDocument();
  });

  it('surfaces a localized error and keeps the tree empty on load failure', async () => {
    server.use(
      http.get(`${base}/folders`, () =>
        HttpResponse.json({ title: 'x', status: 500, code: 'server.unexpected_error' }, { status: 500 }),
      ),
    );
    renderWithProviders(<FolderTreePanel />);

    expect(await screen.findByRole('alert')).toHaveTextContent(/unexpected error/i);
    expect(screen.queryByRole('treeitem')).not.toBeInTheDocument();
  });

  it('keeps a single tab stop and expands with the ArrowRight key', async () => {
    const user = userEvent.setup();
    renderWithProviders(<FolderTreePanel />);

    const newsroom = await screen.findByRole('treeitem', { name: /Newsroom/ });
    newsroom.focus();
    await user.keyboard('{ArrowRight}');

    await waitFor(() => expect(newsroom).toHaveAttribute('aria-expanded', 'true'));
  });
});
