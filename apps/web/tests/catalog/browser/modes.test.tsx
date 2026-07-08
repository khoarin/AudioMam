import { describe, expect, it } from 'vitest';
import { screen, within } from '@testing-library/react';
import { renderWithProviders } from '../../test-utils';
import type { FileEntry } from '@lib/apiClient';
import { DetailList } from '@features/catalog/browser/modes/DetailList';
import { MosaicGrid } from '@features/catalog/browser/modes/MosaicGrid';
import { SnippetList } from '@features/catalog/browser/modes/SnippetList';

// Sprint 9 / spec 015 US1 (T015): the three display modes render the SAME entries in the order
// received from the server. The fixture order is deliberately NOT ASCII/code-unit order ('Đ' > 'Ê' >
// 'B' by code unit), so any client-side re-sort breaks these assertions — files arrive already
// sorted (Vietnamese-aware, server-side) and must never be re-sorted by the client.
const files: FileEntry[] = [
  {
    id: 'f-1',
    folderId: 'folder-1',
    name: 'Đưa cơm cho mẹ đi cày.mp2',
    title: 'Đưa cơm cho mẹ đi cày',
    ownerId: 'owner-1',
    groupId: 'group-1',
    categoryId: 'cat-music',
    statusId: 'st-approved',
    media: {
      format: 'mpeg1_layer2',
      durationMs: 245_000, // 04:05
      sampleRateHz: 48_000,
      channels: 2,
      bitDepth: null,
      bitRateKbps: 256,
      sizeBytes: 7_840_000,
      sourceFileName: 'dua-com-cho-me-di-cay.mp2',
    },
  },
  {
    id: 'f-2',
    folderId: 'folder-1',
    name: 'Bản tin sáng.wav',
    title: 'Bản tin sáng',
    ownerId: 'owner-2',
    groupId: 'group-1',
    categoryId: 'cat-news',
    statusId: 'st-draft',
    media: {
      format: 'pcm_wav',
      durationMs: 83_000, // 01:23
      sampleRateHz: 44_100,
      channels: 2,
      bitDepth: 16,
      bitRateKbps: null,
      sizeBytes: 14_632_400,
      sourceFileName: 'ban-tin-sang.wav',
    },
  },
  {
    // A placeholder entry with no imported audio yet — media is null.
    id: 'f-3',
    folderId: 'folder-1',
    name: 'Ê-đê dân ca (chưa có nội dung)',
    title: null,
    ownerId: 'owner-1',
    groupId: 'group-2',
    categoryId: 'cat-music',
    statusId: 'st-draft',
    media: null,
  },
];

const receivedOrder = [
  'Đưa cơm cho mẹ đi cày.mp2',
  'Bản tin sáng.wav',
  'Ê-đê dân ca (chưa có nội dung)',
];

const DURATION_PATTERN = /\d{2,}:\d{2}/;

describe('DetailList (detail mode)', () => {
  it('renders rows with name/title/duration/format/status/category/owner columns in received order', () => {
    renderWithProviders(<DetailList files={files} />);

    const table = screen.getByRole('table');
    for (const column of ['Name', 'Title', 'Duration', 'Format', 'Status', 'Category', 'Owner']) {
      expect(within(table).getByRole('columnheader', { name: column })).toBeInTheDocument();
    }

    const [, ...rows] = within(table).getAllByRole('row'); // skip the header row
    expect(rows).toHaveLength(3);
    expect(rows.map((row) => within(row).getAllByRole('cell')[0].textContent)).toEqual(receivedOrder);

    // Row content: duration formatted mm:ss, format label, reference ids present as raw ids for now.
    expect(within(rows[0]).getByText('04:05')).toBeInTheDocument();
    expect(within(rows[0]).getByText('MPEG-1 Layer II')).toBeInTheDocument();
    expect(within(rows[0]).getByText('st-approved')).toBeInTheDocument();
    expect(within(rows[0]).getByText('cat-music')).toBeInTheDocument();
    expect(within(rows[0]).getByText('owner-1')).toBeInTheDocument();
    expect(within(rows[1]).getByText('01:23')).toBeInTheDocument();
    expect(within(rows[1]).getByText('WAV (PCM)')).toBeInTheDocument();
    expect(within(rows[1]).getByText('Bản tin sáng')).toBeInTheDocument(); // title column
  });

  it('marks an entry without media as empty: no duration, an accessible empty label', () => {
    renderWithProviders(<DetailList files={files} />);

    const emptyRow = screen.getByText('Ê-đê dân ca (chưa có nội dung)').closest('tr');
    expect(emptyRow).not.toBeNull();
    expect(emptyRow).toHaveTextContent('Empty file');
    expect(emptyRow!.textContent).not.toMatch(DURATION_PATTERN);
  });

  it('renders a friendly message for an empty folder', () => {
    renderWithProviders(<DetailList files={[]} />);
    expect(screen.getByText('This folder is empty.')).toBeInTheDocument();
  });
});

describe('MosaicGrid (mosaic mode)', () => {
  it('renders tiles with name + duration in received order', () => {
    renderWithProviders(<MosaicGrid files={files} />);

    const tiles = screen.getAllByRole('listitem');
    expect(tiles).toHaveLength(3);
    for (const [index, name] of receivedOrder.entries()) {
      expect(within(tiles[index]).getByText(name)).toBeInTheDocument();
    }
    expect(within(tiles[0]).getByText('04:05')).toBeInTheDocument();
    expect(within(tiles[1]).getByText('01:23')).toBeInTheDocument();
  });

  it('marks an entry without media as empty instead of showing a duration', () => {
    renderWithProviders(<MosaicGrid files={files} />);

    const emptyTile = screen.getAllByRole('listitem')[2];
    expect(within(emptyTile).getByText('Empty file')).toBeInTheDocument();
    expect(emptyTile.textContent).not.toMatch(DURATION_PATTERN);
  });

  it('renders a friendly message for an empty folder', () => {
    renderWithProviders(<MosaicGrid files={[]} />);
    expect(screen.getByText('This folder is empty.')).toBeInTheDocument();
  });
});

describe('SnippetList (snippet mode)', () => {
  it('renders compact rows with name + a short metadata summary in received order', () => {
    renderWithProviders(<SnippetList files={files} />);

    const rows = screen.getAllByRole('listitem');
    expect(rows).toHaveLength(3);
    for (const [index, name] of receivedOrder.entries()) {
      expect(within(rows[index]).getByText(name)).toBeInTheDocument();
    }
    // The summary carries duration + format.
    expect(rows[0].textContent).toContain('04:05');
    expect(rows[0].textContent).toContain('MPEG-1 Layer II');
    expect(rows[1].textContent).toContain('01:23');
    expect(rows[1].textContent).toContain('WAV (PCM)');
  });

  it('marks an entry without media as empty instead of showing a summary', () => {
    renderWithProviders(<SnippetList files={files} />);

    const emptyRow = screen.getAllByRole('listitem')[2];
    expect(within(emptyRow).getByText('Empty file')).toBeInTheDocument();
    expect(emptyRow.textContent).not.toMatch(DURATION_PATTERN);
  });

  it('renders a friendly message for an empty folder', () => {
    renderWithProviders(<SnippetList files={[]} />);
    expect(screen.getByText('This folder is empty.')).toBeInTheDocument();
  });
});

describe('Vietnamese rendering', () => {
  it('renders Vietnamese file names with diacritics intact in every mode', () => {
    const { unmount: unmountDetail } = renderWithProviders(<DetailList files={files} />);
    expect(screen.getByText('Đưa cơm cho mẹ đi cày.mp2')).toBeInTheDocument();
    unmountDetail();

    const { unmount: unmountMosaic } = renderWithProviders(<MosaicGrid files={files} />);
    expect(screen.getByText('Bản tin sáng.wav')).toBeInTheDocument();
    unmountMosaic();

    renderWithProviders(<SnippetList files={files} />);
    expect(screen.getByText('Ê-đê dân ca (chưa có nội dung)')).toBeInTheDocument();
  });
});
