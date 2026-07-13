import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithProviders } from '../test-utils';

/**
 * Spec 028 rework — the two-step recorder flow end-to-end (session mocked, no real Web Audio /
 * network): Record opens the setup dialog (input acquired up front for permission + live indicator),
 * the destination (folder + file name for a **new file**) is chosen right in the popup, Continue opens
 * the recording dialog which stays idle until Record, then Save records into the new file.
 */

const stopCapture = vi.fn(() => ({ channels: [new Float32Array(48_000)], sampleRate: 48_000 }));
const beginCapture = vi.fn();
const mockSession = {
  sampleRate: 48_000,
  levels: () => ({ left: 0, right: 0 }),
  beginCapture,
  pause: vi.fn(),
  resume: vi.fn(),
  isCapturing: () => false,
  isPaused: () => false,
  hasCapture: () => true,
  capturedFrames: () => 48_000,
  stopCapture,
  play: vi.fn(),
  stopPlay: vi.fn(),
  isPlaying: () => false,
  dispose: vi.fn(),
};
const createRecordingSession = vi.fn(() => Promise.resolve(mockSession));
vi.mock('@features/editor/engine/recordingSession', () => ({ createRecordingSession }));

vi.mock('@features/editor/platform', async (importActual) => ({
  ...(await importActual<typeof import('@features/editor/platform')>()),
  listInputDevices: () => Promise.resolve([{ deviceId: 'mic-1', label: 'Mic 1' }]),
}));

const recordNew = vi.fn();
vi.mock('@features/editor/recording/recordingApi', () => ({
  recordIntoNewFile: (...a: unknown[]) => recordNew(...a),
}));

const ROOT = { id: 'fold-1', name: 'Recordings', parentId: null, ownerId: 'o', isPersonal: false };
vi.mock('@features/catalog/api', () => ({
  useFolderRoots: () => ({ data: [ROOT], isPending: false }),
  useFolderContents: () => ({ data: { folders: [], files: [] } }),
  catalogKeys: { contents: (id: string) => ['catalog', 'folders', 'contents', id] },
}));

const engineMock = { play: vi.fn(() => Promise.resolve()), pause: vi.fn(), resume: vi.fn(), stop: vi.fn(), dispose: vi.fn(), scrub: vi.fn() };
vi.mock('@features/editor/engine/playbackEngine', () => ({
  getPlaybackEngine: () => engineMock,
  createPlaybackEngine: () => engineMock,
}));

const { TransportBar } = await import('@features/editor/panels/TransportBar');
const { useEditorStore } = await import('@features/editor/editorStore');
const { useTransportStore } = await import('@features/editor/transportStore');

const RECORDED_FILE = {
  id: 'rec-file-1',
  folderId: 'fold-1',
  name: 'interview.wav',
  media: { format: 'pcm_wav', durationMs: 1_000, sampleRateHz: 48_000, channels: 1 },
};

beforeEach(() => {
  vi.clearAllMocks();
  recordNew.mockResolvedValue(RECORDED_FILE);
  act(() => {
    useEditorStore.getState().newEdit();
    useTransportStore.getState().reset();
  });
});

afterEach(() => act(() => useEditorStore.getState().newEdit()));

const tracks = () => useEditorStore.getState().edl.tracks[0].segments;

describe('two-step record flow', () => {
  it('opens the setup dialog and requests input up front', async () => {
    const user = userEvent.setup();
    renderWithProviders(<TransportBar />);
    await user.click(screen.getByRole('button', { name: 'Record' }));

    expect(await screen.findByText('Set up recording')).toBeInTheDocument();
    expect(createRecordingSession).toHaveBeenCalledTimes(1); // permission requested before recording
    expect(await screen.findByRole('meter', { name: 'Microphone input level' })).toBeInTheDocument();
  });

  it('picks a folder + file name, then records into a new file (capture-only)', async () => {
    const user = userEvent.setup();
    renderWithProviders(<TransportBar />);
    await user.click(screen.getByRole('button', { name: 'Record' }));
    await screen.findByRole('meter', { name: 'Microphone input level' });

    // Choose the destination folder + file name right here in the popup.
    await user.click(screen.getByRole('button', { name: 'Recordings' }));
    await user.type(screen.getByRole('textbox', { name: 'File name' }), 'interview');

    // Continue → the recording dialog (idle — nothing captured yet).
    await user.click(screen.getByRole('button', { name: 'Continue' }));
    expect(await screen.findByText('Recording — interview')).toBeInTheDocument();
    expect(beginCapture).not.toHaveBeenCalled();

    // Record starts capture only now.
    await user.click(screen.getByRole('button', { name: 'Record' }));
    expect(beginCapture).toHaveBeenCalledTimes(1);

    // Save records into the new file and closes; the edit's tracks are untouched (capture-only).
    await user.click(screen.getByRole('button', { name: 'Save recording' }));
    await waitFor(() => {
      expect(stopCapture).toHaveBeenCalled();
      expect(recordNew).toHaveBeenCalledWith('fold-1', expect.any(Blob), 'interview.wav');
    });
    expect(tracks()).toHaveLength(0);
    await waitFor(() => expect(screen.queryByText(/Recording —/)).not.toBeInTheDocument());
  });

  const openRecordingDialog = async (user: ReturnType<typeof userEvent.setup>) => {
    renderWithProviders(<TransportBar />);
    await user.click(screen.getByRole('button', { name: 'Record' }));
    await screen.findByRole('meter', { name: 'Microphone input level' });
    await user.click(screen.getByRole('button', { name: 'Recordings' }));
    await user.type(screen.getByRole('textbox', { name: 'File name' }), 'interview');
    await user.click(screen.getByRole('button', { name: 'Continue' }));
    await screen.findByText('Recording — interview');
    await user.click(screen.getByRole('button', { name: 'Record' }));
  };

  it('releases input resources on Save immediately, not after the upload finishes', async () => {
    const user = userEvent.setup();
    let finishUpload!: (file: typeof RECORDED_FILE) => void;
    recordNew.mockReturnValue(new Promise((resolve) => { finishUpload = resolve; })); // upload stays in-flight
    await openRecordingDialog(user);

    await user.click(screen.getByRole('button', { name: 'Save recording' }));

    // Mic + AudioContext are released the moment the user saves — the take is already in memory, so the
    // (still-pending) upload must not keep the input open. Old behavior only disposed on unmount.
    await waitFor(() => expect(mockSession.dispose).toHaveBeenCalled());
    expect(stopCapture).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Recording — interview')).toBeInTheDocument(); // still open (upload pending)

    act(() => finishUpload(RECORDED_FILE));
    await waitFor(() => expect(screen.queryByText(/Recording —/)).not.toBeInTheDocument());
  });

  it('releases input resources on Discard without saving', async () => {
    const user = userEvent.setup();
    await openRecordingDialog(user);

    await user.click(screen.getByRole('button', { name: 'Discard' }));

    await waitFor(() => expect(screen.queryByText(/Recording —/)).not.toBeInTheDocument());
    expect(mockSession.dispose).toHaveBeenCalled();
    expect(recordNew).not.toHaveBeenCalled(); // discard never persists
  });
});
