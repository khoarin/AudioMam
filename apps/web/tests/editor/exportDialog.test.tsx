import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithProviders } from '../test-utils';
import { newEdit, type Edl } from '@features/editor/engine/edlModel';

/**
 * Feature 029 US1 (T007): the editor export dialog. Render + upload are mocked (no Web Audio /
 * network) so we test the WIRING: format picker → download triggers render → upload → device save
 * with the right filename; the toolbar Export button opens the dialog and is disabled on an empty
 * edit; an unresolved source refuses before rendering.
 */

const renderEditToWav = vi.fn(async () => new Uint8Array([1, 2, 3, 4]));
vi.mock('@features/editor/engine/renderEdit', async (orig) => ({
  ...(await orig<typeof import('@features/editor/engine/renderEdit')>()),
  renderEditToWav: (...a: unknown[]) => renderEditToWav(...a),
}));

const exportEditDownload = vi.fn(async () => new Blob(['rendition'], { type: 'audio/mpeg' }));
const exportEditToWatchFolder = vi.fn(async () => ({ exportedAs: 'My Edit-20260711Z', format: 'bwf' }));
vi.mock('@lib/apiClient', async (orig) => ({
  ...(await orig<typeof import('@lib/apiClient')>()),
  exportEditDownload: (...a: unknown[]) => exportEditDownload(...a),
  exportEditToWatchFolder: (...a: unknown[]) => exportEditToWatchFolder(...a),
}));

const toastSuccess = vi.fn();
vi.mock('sonner', () => ({ toast: { success: (...a: unknown[]) => toastSuccess(...a), error: vi.fn() } }));

const { ExportDialog } = await import('@features/editor/ExportDialog');
const { EditToolbar } = await import('@features/editor/EditToolbar');
const { useEditorStore } = await import('@features/editor/editorStore');

function edlWithSegment(): Edl {
  const base = newEdit(48_000);
  return {
    ...base,
    tracks: [
      {
        ...base.tracks[0],
        segments: [{ id: 's0', sourceFileId: 'src-1', sourceInFrames: 0, sourceOutFrames: 1_000, positionFrames: 0 }],
      },
    ],
  };
}

const setEdit = (edl: Edl, unresolved: string[] = [], savedId: string | null = null) =>
  act(() =>
    useEditorStore.setState({
      edl,
      name: 'My Edit',
      savedId,
      sourceInfo: { 'src-1': { format: 'pcm_wav' } } as never,
      unresolvedSourceIds: unresolved,
    }),
  );

let savedName: string | null = null;
beforeEach(() => {
  vi.clearAllMocks();
  savedName = null;
  // jsdom lacks object-URL support; stub it and capture the download filename.
  URL.createObjectURL = vi.fn(() => 'blob:x');
  URL.revokeObjectURL = vi.fn();
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    savedName = this.download;
  });
});
afterEach(() => act(() => useEditorStore.getState().newEdit()));

describe('ExportDialog', () => {
  it('renders the current edit and downloads it in the chosen format', async () => {
    const user = userEvent.setup();
    setEdit(edlWithSegment());
    const onOpenChange = vi.fn();
    renderWithProviders(<ExportDialog open onOpenChange={onOpenChange} />);

    await user.click(screen.getByRole('radio', { name: 'Broadcast WAV' }));
    await user.click(screen.getByRole('button', { name: 'Download' }));

    await waitFor(() => expect(exportEditDownload).toHaveBeenCalled());
    expect(renderEditToWav).toHaveBeenCalledTimes(1);
    const [, format, name] = exportEditDownload.mock.calls[0] as [Blob, string, string];
    expect(format).toBe('bwf');
    expect(name).toBe('My Edit');
    expect(savedName).toBe('My Edit.wav'); // .wav for Broadcast WAV
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false)); // closes on success
  });

  it('exports to the watch folder with the saved edit id and toasts the result', async () => {
    const user = userEvent.setup();
    setEdit(edlWithSegment(), [], 'edit-1');
    const onOpenChange = vi.fn();
    renderWithProviders(<ExportDialog open onOpenChange={onOpenChange} />);

    await user.click(screen.getByRole('radio', { name: 'Watch folder' }));
    await user.click(screen.getByRole('button', { name: 'Export' }));

    await waitFor(() => expect(exportEditToWatchFolder).toHaveBeenCalled());
    expect(renderEditToWav).toHaveBeenCalledTimes(1);
    const [, , , editId] = exportEditToWatchFolder.mock.calls[0] as [Blob, string, string, string];
    expect(editId).toBe('edit-1'); // audits the saved edit
    expect(exportEditDownload).not.toHaveBeenCalled();
    await waitFor(() => expect(toastSuccess).toHaveBeenCalled());
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
  });

  it('refuses (no render/upload) when a source is unresolved', async () => {
    const user = userEvent.setup();
    setEdit(edlWithSegment(), ['src-1']);
    renderWithProviders(<ExportDialog open onOpenChange={vi.fn()} />);

    await user.click(screen.getByRole('button', { name: 'Download' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/can't be accessed/i);
    expect(renderEditToWav).not.toHaveBeenCalled();
    expect(exportEditDownload).not.toHaveBeenCalled();
  });

  it('shows progress while exporting and cancels cleanly with no artifact', async () => {
    const user = userEvent.setup();
    // Upload that only settles when the request is aborted (simulates an in-flight export).
    exportEditDownload.mockImplementationOnce(
      (_m: Blob, _f: string, _n: string, signal?: AbortSignal) =>
        new Promise((_, reject) => signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')))),
    );
    setEdit(edlWithSegment());
    const onOpenChange = vi.fn();
    renderWithProviders(<ExportDialog open onOpenChange={onOpenChange} />);

    await user.click(screen.getByRole('button', { name: 'Download' }));
    expect(await screen.findByRole('status')).toHaveTextContent(/uploading|rendering/i); // progress shown

    await user.click(screen.getByRole('button', { name: 'Cancel' }));

    await waitFor(() => expect(screen.getByRole('button', { name: 'Download' })).toBeEnabled());
    expect(savedName).toBeNull(); // nothing saved on cancel
    expect(onOpenChange).not.toHaveBeenCalledWith(false); // did not "succeed-close"
    expect(screen.queryByRole('alert')).not.toBeInTheDocument(); // a cancel is not an error
  });

  it('shows an error when the export fails', async () => {
    const user = userEvent.setup();
    exportEditDownload.mockRejectedValueOnce(new Error('boom'));
    setEdit(edlWithSegment());
    renderWithProviders(<ExportDialog open onOpenChange={vi.fn()} />);

    await user.click(screen.getByRole('button', { name: 'Download' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/failed/i);
  });
});

describe('EditToolbar Export button', () => {
  it('is disabled on an empty edit and opens the dialog when there is audio', async () => {
    const user = userEvent.setup();

    setEdit(newEdit(48_000)); // empty
    const { unmount } = renderWithProviders(<EditToolbar />);
    expect(screen.getByRole('button', { name: 'Export' })).toBeDisabled();
    unmount();

    setEdit(edlWithSegment());
    renderWithProviders(<EditToolbar />);
    const button = screen.getByRole('button', { name: 'Export' });
    expect(button).toBeEnabled();
    await user.click(button);
    expect(await screen.findByText('Export edit')).toBeInTheDocument();
  });
});
