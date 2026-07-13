import { describe, it, expect, vi, beforeEach } from 'vitest';

/**
 * T013 — punch destination glue (spec 030 US1, FR-004): the client find-or-create "Recordings"
 * folder + saving a punch take through the EXISTING import endpoint (auto-named, date/time,
 * server-side auto-uniquify). No new server contract (contracts/README.md).
 */

const listRootFolders = vi.fn();
const createFolder = vi.fn();
vi.mock('@lib/apiClient', async (importActual) => ({
  ...(await importActual<typeof import('@lib/apiClient')>()),
  listRootFolders: (...a: unknown[]) => listRootFolders(...a),
  createFolder: (...a: unknown[]) => createFolder(...a),
}));

const { findOrCreateRecordingsFolder, savePunchTake, punchTakeFileName, RECORDINGS_FOLDER_NAME } = await import(
  '@features/editor/recording/recordingApi'
);
const { ApiError } = await import('@lib/apiClient');

const RECORDINGS = { id: 'fold-rec', name: 'Recordings', parentId: null, ownerId: 'o', isPersonal: false };
const OTHER = { id: 'fold-x', name: 'Music', parentId: null, ownerId: 'o', isPersonal: false };
const FILE = {
  id: 'file-1',
  folderId: 'fold-rec',
  name: 'punch-2026-07-12-1030.wav',
  media: { format: 'pcm_wav', durationMs: 2000, sampleRateHz: 48_000, channels: 1 },
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

describe('findOrCreateRecordingsFolder', () => {
  it('returns the existing root "Recordings" folder without creating one', async () => {
    listRootFolders.mockResolvedValue([OTHER, RECORDINGS]);
    const folder = await findOrCreateRecordingsFolder();
    expect(folder).toEqual(RECORDINGS);
    expect(createFolder).not.toHaveBeenCalled();
  });

  it('creates the root folder (stable, unlocalized name) when absent', async () => {
    listRootFolders.mockResolvedValue([OTHER]);
    createFolder.mockResolvedValue(RECORDINGS);
    const folder = await findOrCreateRecordingsFolder();
    expect(createFolder).toHaveBeenCalledWith({ name: RECORDINGS_FOLDER_NAME, parentId: null });
    expect(folder).toEqual(RECORDINGS);
  });
});

describe('punchTakeFileName', () => {
  it('generates a date/time WAV name (server auto-uniquifies on collision)', () => {
    const name = punchTakeFileName(new Date(2026, 6, 12, 9, 5, 7));
    expect(name).toBe('punch-2026-07-12-090507.wav');
  });
});

describe('savePunchTake', () => {
  it('imports the take into the Recordings folder via the existing import endpoint', async () => {
    listRootFolders.mockResolvedValue([RECORDINGS]);
    const fetchMock = vi.fn(() =>
      Promise.resolve({ status: 201, json: () => Promise.resolve(FILE) } as unknown as Response),
    );
    vi.stubGlobal('fetch', fetchMock);
    const blob = new Blob([new Uint8Array(8)], { type: 'audio/wav' });
    const file = await savePunchTake(blob, 'punch-2026-07-12-090507.wav');
    expect(file).toEqual(FILE);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toContain('/folders/fold-rec/files/import');
    expect(init.method).toBe('POST');
    const form = init.body as FormData;
    expect(form.get('file')).toBeInstanceOf(Blob);
  });

  it('surfaces a typed error when the import fails (FR-015: report, retry allowed)', async () => {
    listRootFolders.mockResolvedValue([RECORDINGS]);
    vi.stubGlobal(
      'fetch',
      vi.fn(() =>
        Promise.resolve({
          status: 507,
          json: () => Promise.resolve({ code: 'storage.full', title: 'No space' }),
        } as unknown as Response),
      ),
    );
    await expect(savePunchTake(new Blob([]), 'punch.wav')).rejects.toBeInstanceOf(ApiError);
  });
});
