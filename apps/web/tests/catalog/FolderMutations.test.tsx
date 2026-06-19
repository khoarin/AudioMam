import { http, HttpResponse } from 'msw';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { server } from '@/mocks/server';
import { renderWithProviders } from '../test-utils';
import { FolderTreePanel } from '@features/catalog/FolderTreePanel';

const base = 'http://localhost/api';

async function openTree() {
  renderWithProviders(<FolderTreePanel />);
  await screen.findByRole('treeitem', { name: /Newsroom/ });
}

describe('Create folder (US2)', () => {
  it('creates a root folder from a valid name', async () => {
    const user = userEvent.setup();
    let posted: unknown = null;
    server.use(
      http.post(`${base}/folders`, async ({ request }) => {
        posted = await request.json();
        return HttpResponse.json(
          { id: 'n', name: 'Archive', parentId: null, ownerId: 'u1', isPersonal: false },
          { status: 201 },
        );
      }),
    );
    await openTree();

    await user.click(screen.getByRole('button', { name: /New folder/ }));
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByLabelText(/Folder name/), 'Archive');
    await user.click(within(dialog).getByRole('button', { name: /^Create$/ }));

    await screen.findByRole('treeitem', { name: /Newsroom/ }); // dialog closed, tree still there
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(posted).toEqual({ name: 'Archive', parentId: null });
  });

  it('rejects an empty name client-side without calling the server', async () => {
    const user = userEvent.setup();
    let called = false;
    server.use(
      http.post(`${base}/folders`, () => {
        called = true;
        return HttpResponse.json({}, { status: 201 });
      }),
    );
    await openTree();

    await user.click(screen.getByRole('button', { name: /New folder/ }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: /^Create$/ }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(/required/i);
    expect(called).toBe(false);
  });

  it('maps a duplicate-name server error to a localized field error (no false success)', async () => {
    const user = userEvent.setup();
    server.use(
      http.post(`${base}/folders`, () =>
        HttpResponse.json(
          { title: 'x', status: 409, code: 'catalog.folder.duplicate_name' },
          { status: 409 },
        ),
      ),
    );
    await openTree();

    await user.click(screen.getByRole('button', { name: /New folder/ }));
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByLabelText(/Folder name/), 'Newsroom');
    await user.click(within(dialog).getByRole('button', { name: /^Create$/ }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(/already exists/i);
    expect(screen.getByRole('dialog')).toBeInTheDocument(); // stays open on failure
  });
});

describe('Rename & delete (US3)', () => {
  it('renames a folder via the actions menu', async () => {
    const user = userEvent.setup();
    let patched: unknown = null;
    server.use(
      http.patch(`${base}/folders/:id`, async ({ request, params }) => {
        patched = await request.json();
        return HttpResponse.json({
          id: params.id,
          name: 'Sports',
          parentId: null,
          ownerId: 'u1',
          isPersonal: false,
        });
      }),
    );
    await openTree();

    await user.click(screen.getByRole('button', { name: /Folder actions for Newsroom/ }));
    await user.click(await screen.findByRole('menuitem', { name: /Rename/ }));
    const dialog = await screen.findByRole('dialog');
    const input = within(dialog).getByLabelText(/Folder name/);
    await user.clear(input);
    await user.type(input, 'Sports');
    await user.click(within(dialog).getByRole('button', { name: /^Rename$/ }));

    await screen.findByRole('treeitem', { name: /Newsroom/ });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(patched).toEqual({ name: 'Sports' });
  });

  it('asks for confirmation and deletes a folder', async () => {
    const user = userEvent.setup();
    let deleted = false;
    server.use(
      http.delete(`${base}/folders/:id`, () => {
        deleted = true;
        return new HttpResponse(null, { status: 204 });
      }),
    );
    await openTree();

    await user.click(screen.getByRole('button', { name: /Folder actions for Newsroom/ }));
    await user.click(await screen.findByRole('menuitem', { name: /Delete/ }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(/will be removed/i)).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: /^Delete$/ }));

    await screen.findByRole('treeitem', { name: /Newsroom/ });
    expect(deleted).toBe(true);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('cancelling the delete confirmation changes nothing', async () => {
    const user = userEvent.setup();
    let deleted = false;
    server.use(
      http.delete(`${base}/folders/:id`, () => {
        deleted = true;
        return new HttpResponse(null, { status: 204 });
      }),
    );
    await openTree();

    await user.click(screen.getByRole('button', { name: /Folder actions for Newsroom/ }));
    await user.click(await screen.findByRole('menuitem', { name: /Delete/ }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: /Cancel/ }));

    expect(deleted).toBe(false);
  });
});
