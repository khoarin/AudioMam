import { describe, expect, it, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { I18nextProvider } from 'react-i18next';
import { http, HttpResponse } from 'msw';
import i18n from '@i18n';
import { server } from '@/mocks/server';
import type { FileEntry, MediaInfo } from '@lib/apiClient';
import { DetailList } from '@features/catalog/browser/modes/DetailList';
import { useEditorStore } from '@features/editor/editorStore';

/**
 * Sprint 15 (feature 023, T018 / T013 integration) — the "Open in editor" catalog action brings a
 * file into the editor as a segment. Gated behind the Editor flag; shown only for entries that carry
 * audio the editor can open (an entry with no media offers no such action — FR-019/remediation G3).
 */

const base = 'http://localhost/api';

const media = (): MediaInfo => ({
  format: 'pcm_wav',
  durationMs: 1_000,
  sampleRateHz: 48_000,
  channels: 1,
  bitDepth: 16,
  bitRateKbps: null,
  sizeBytes: 1_000,
  sourceFileName: 'clip.wav',
});

const file = (over: Partial<FileEntry> = {}): FileEntry => ({
  id: 'file-1',
  folderId: 'folder-1',
  name: 'clip.wav',
  title: null,
  ownerId: 'u1',
  groupId: 'g1',
  categoryId: 'c1',
  statusId: 's1',
  media: media(),
  ...over,
});

function enableEditor() {
  server.use(
    http.get(`${base}/features`, () =>
      HttpResponse.json([
        { name: 'Catalog', enabled: true },
        { name: 'FileOps', enabled: true },
        { name: 'Editor', enabled: true },
      ]),
    ),
  );
}

function renderList(files: FileEntry[]) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <I18nextProvider i18n={i18n}>
      <QueryClientProvider client={queryClient}>
        <DetailList files={files} />
      </QueryClientProvider>
    </I18nextProvider>,
  );
}

async function openActionsMenu(user: ReturnType<typeof userEvent.setup>, name = 'clip.wav') {
  const trigger = await screen.findByRole('button', { name: new RegExp(`actions for ${name}`, 'i') });
  await user.click(trigger);
}

describe('Open in editor (catalog action)', () => {
  beforeEach(() => {
    i18n.changeLanguage('en');
    useEditorStore.getState().newEdit();
  });

  it('offers "Open in editor" for an audio file and appends it as a segment', async () => {
    enableEditor();
    const user = userEvent.setup();
    renderList([file()]);

    await openActionsMenu(user);
    const item = await screen.findByRole('menuitem', { name: /open in editor/i });
    await user.click(item);

    // The bring-in appends the segment synchronously (decode/peaks load afterwards).
    await waitFor(() =>
      expect(useEditorStore.getState().edl.tracks[0].segments).toHaveLength(1),
    );
    expect(useEditorStore.getState().edl.tracks[0].segments[0].sourceFileId).toBe('file-1');
  });

  it('does not offer "Open in editor" for an entry with no audio', async () => {
    enableEditor();
    const user = userEvent.setup();
    renderList([file({ media: null })]);

    await openActionsMenu(user);
    expect(await screen.findByRole('menuitem', { name: /rename/i })).toBeInTheDocument();
    expect(screen.queryByRole('menuitem', { name: /open in editor/i })).not.toBeInTheDocument();
  });
});
