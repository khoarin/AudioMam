import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithProviders } from '../test-utils';
import type { PunchSessionCallbacks, PunchSessionOptions, PunchTakeResult } from '@features/editor/engine/punchSession';

/**
 * T012 — US1 punch in/out end-to-end at the component level (spec 030, FR-001..FR-007/FR-015/
 * FR-017/FR-018). The punch session, playback engine, and persistence are mocked; the tests drive
 * the session callbacks like the engine would.
 */

let sessionOptions: PunchSessionOptions | null = null;
let sessionCallbacks: PunchSessionCallbacks | null = null;
let fakeTake: PunchTakeResult | null = null;
const fakeSession = {
  start: vi.fn(() => {
    sessionCallbacks?.onPhase('preroll');
    return Promise.resolve();
  }),
  stop: vi.fn(),
  take: vi.fn(() => fakeTake),
  discard: vi.fn(),
  phase: vi.fn(() => 'review' as const),
  dispose: vi.fn(),
};
const createPunchSession = vi.fn((options: PunchSessionOptions, callbacks: PunchSessionCallbacks) => {
  sessionOptions = options;
  sessionCallbacks = callbacks;
  return fakeSession;
});
vi.mock('@features/editor/engine/punchSession', async (importActual) => ({
  ...(await importActual<typeof import('@features/editor/engine/punchSession')>()),
  createPunchSession: (...a: [PunchSessionOptions, PunchSessionCallbacks]) => createPunchSession(...a),
}));

const savePunchTake = vi.fn();
vi.mock('@features/editor/recording/recordingApi', () => ({
  RECORDINGS_FOLDER_NAME: 'Recordings',
  findOrCreateRecordingsFolder: vi.fn(),
  punchTakeFileName: () => 'punch-test.wav',
  savePunchTake: (...a: unknown[]) => savePunchTake(...a),
  recordIntoNewFile: vi.fn(),
  attachRecordedMedia: vi.fn(),
}));

const engineMock = { play: vi.fn(() => Promise.resolve()), pause: vi.fn(), resume: vi.fn(), stop: vi.fn(), dispose: vi.fn(), scrub: vi.fn() };
vi.mock('@features/editor/engine/playbackEngine', async (importActual) => ({
  ...(await importActual<typeof import('@features/editor/engine/playbackEngine')>()),
  getPlaybackEngine: () => engineMock,
}));

let editorFlagEnabled = true;
vi.mock('@features/featureFlags/useFeatureFlag', () => ({
  useFeatureFlag: () => ({ enabled: editorFlagEnabled, isPending: false }),
}));

vi.mock('@features/editor/platform', async (importActual) => ({
  ...(await importActual<typeof import('@features/editor/platform')>()),
  listInputDevices: () =>
    Promise.resolve([
      { deviceId: 'mic-usb', label: 'USB Microphone' },
      { deviceId: 'mic-hs', label: 'Headset Mic' },
    ]),
}));

const { TransportBar } = await import('@features/editor/panels/TransportBar');
const { TrackControls } = await import('@features/editor/panels/TrackControls');
const { useEditorStore } = await import('@features/editor/editorStore');
const { useTransportStore } = await import('@features/editor/transportStore');
const { useSelectionStore } = await import('@features/editor/selectionStore');

const SR = 48_000;
const RECORDED_FILE = {
  id: 'rec-file-1',
  folderId: 'fold-rec',
  name: 'punch-test.wav',
  media: { format: 'pcm_wav', durationMs: 1000, sampleRateHz: SR, channels: 1 },
};

/** One 10 s source segment on track 0 (frames [0, 480 000)). */
function seedEdit(): void {
  act(() => {
    useEditorStore.getState().newEdit();
    useEditorStore
      .getState()
      .addSource({ id: 'src-1', durationMs: 10_000, sampleRateHz: SR, name: 'src.wav', format: 'pcm_wav' }, 0);
  });
}

const trackSegments = () =>
  [...useEditorStore.getState().edl.tracks[0].segments].sort((a, b) => a.positionFrames - b.positionFrames);

/** Arm track 0 and mark the region [1 s, 2 s) through the UI. */
async function armAndMarkRegion(user: ReturnType<typeof userEvent.setup>): Promise<void> {
  act(() => useTransportStore.getState().armTrack(0));
  act(() => useTransportStore.getState().seek(SR));
  await user.click(screen.getByRole('button', { name: /set punch in/i }));
  act(() => useTransportStore.getState().seek(2 * SR));
  await user.click(screen.getByRole('button', { name: /set punch out/i }));
}

/** Arm the punch and start recording; drive the session to review with a full-span take. */
async function recordToReview(user: ReturnType<typeof userEvent.setup>): Promise<void> {
  await armAndMarkRegion(user);
  await user.click(screen.getByRole('button', { name: /arm punch/i }));
  await user.click(screen.getByRole('button', { name: /start punch/i }));
  act(() => {
    sessionCallbacks?.onPhase('recording');
    sessionCallbacks?.onPhase('postroll');
    sessionCallbacks?.onPhase('review');
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  editorFlagEnabled = true;
  sessionOptions = null;
  sessionCallbacks = null;
  fakeTake = {
    channels: [new Float32Array(SR)], // exactly the 1 s span
    sampleRate: SR,
    span: { inFrames: SR, endFrames: 2 * SR },
  };
  savePunchTake.mockResolvedValue(RECORDED_FILE);
  seedEdit();
});

afterEach(() => act(() => useEditorStore.getState().newEdit()));

describe('US1 — arm toggle (exactly one, FR-001)', () => {
  it('arms a track from its header and arming another disarms the previous', async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <>
        <TrackControls trackIndex={0} trackName="Track 1" />
        <TrackControls trackIndex={1} trackName="Track 2" />
      </>,
    );
    await user.click(screen.getByRole('button', { name: /arm track track 1/i }));
    expect(useTransportStore.getState().armedTrackIndex).toBe(0);
    await user.click(screen.getByRole('button', { name: /arm track track 2/i }));
    expect(useTransportStore.getState().armedTrackIndex).toBe(1);
    // Toggling the armed track off disarms it.
    await user.click(screen.getByRole('button', { name: /arm track track 2/i }));
    expect(useTransportStore.getState().armedTrackIndex).toBeNull();
  });
});

describe('US1 — set in/out & arm gate (FR-001)', () => {
  it('drops the points at the playhead, re-sets on re-invoke, and normalizes', async () => {
    const user = userEvent.setup();
    renderWithProviders(<TransportBar />);
    await armAndMarkRegion(user);
    expect(useTransportStore.getState().punchRegion()).toEqual({ inFrames: SR, outFrames: 2 * SR });
    // Re-set the in-point later than the out-point → normalized region.
    act(() => useTransportStore.getState().seek(3 * SR));
    await user.click(screen.getByRole('button', { name: /set punch in/i }));
    expect(useTransportStore.getState().punchRegion()).toEqual({ inFrames: 2 * SR, outFrames: 3 * SR });
  });

  it('disables Set In/Set Out until a track is armed, and Arm punch until the region is valid', async () => {
    const user = userEvent.setup();
    renderWithProviders(<TransportBar />);
    expect(screen.getByRole('button', { name: /set punch in/i })).toBeDisabled();
    expect(screen.getByRole('button', { name: /set punch out/i })).toBeDisabled();
    act(() => useTransportStore.getState().armTrack(0));
    expect(screen.getByRole('button', { name: /set punch in/i })).toBeEnabled();
    expect(screen.getByRole('button', { name: /arm punch/i })).toBeDisabled(); // no points
    await user.click(screen.getByRole('button', { name: /set punch in/i }));
    expect(screen.getByRole('button', { name: /arm punch/i })).toBeDisabled(); // out missing
    await user.click(screen.getByRole('button', { name: /set punch out/i })); // same playhead ⇒ zero-length
    expect(screen.getByRole('button', { name: /arm punch/i })).toBeDisabled();
  });

  it('refuses arming over a locked segment with localized feedback (FR-006)', async () => {
    const user = userEvent.setup();
    const segmentId = trackSegments()[0].id;
    act(() => {
      useSelectionStore.setState({ selected: [{ trackIndex: 0, segmentId }] });
      useEditorStore.getState().setSelectionLocked(true);
    });
    renderWithProviders(<TransportBar />);
    await armAndMarkRegion(user);
    await user.click(screen.getByRole('button', { name: /arm punch/i }));
    expect(useTransportStore.getState().punchStatus).toBe('idle');
    expect(screen.getByRole('status')).toHaveTextContent(/locked/i);
  });
});

describe('US1 — record ride & keep/discard (FR-002..FR-005, FR-015)', () => {
  it('starts the session with the armed track + region and shows the punch states', async () => {
    const user = userEvent.setup();
    renderWithProviders(<TransportBar />);
    await recordToReview(user);
    expect(createPunchSession).toHaveBeenCalledTimes(1);
    expect(sessionOptions?.armedTrackIndex).toBe(0);
    expect(sessionOptions?.region).toEqual({ inFrames: SR, outFrames: 2 * SR });
    expect(fakeSession.start).toHaveBeenCalled();
    expect(useTransportStore.getState().punchStatus).toBe('review');
    expect(screen.getByRole('button', { name: /keep take/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /discard take/i })).toBeInTheDocument();
  });

  it('Keep saves the take (WAV) then re-splices as ONE undo step; the file persists through undo', async () => {
    const user = userEvent.setup();
    renderWithProviders(<TransportBar />);
    await recordToReview(user);
    await user.click(screen.getByRole('button', { name: /keep take/i }));
    await waitFor(() => expect(savePunchTake).toHaveBeenCalledTimes(1));
    const [blob] = savePunchTake.mock.calls[0] as [Blob, string];
    expect(blob).toBeInstanceOf(Blob);
    await waitFor(() => expect(trackSegments()).toHaveLength(3));
    const segs = trackSegments();
    expect(segs[0]).toMatchObject({ sourceFileId: 'src-1', sourceInFrames: 0, sourceOutFrames: SR });
    expect(segs[1]).toMatchObject({ sourceFileId: 'rec-file-1', positionFrames: SR });
    expect(segs[2]).toMatchObject({ sourceFileId: 'src-1', sourceInFrames: 2 * SR, positionFrames: 2 * SR });
    expect(fakeSession.dispose).toHaveBeenCalled();
    // The take's waveform renders immediately: peaks are computed from the in-memory capture
    // (no decode round-trip) and registered for the new source.
    const peaks = useEditorStore.getState().peaksBySource['rec-file-1'];
    expect(peaks).toBeDefined();
    expect(peaks.max.length).toBeGreaterThan(0);
    // ONE undo restores the exact pre-punch arrangement (FR-005); the saved file is untouched.
    act(() => useEditorStore.getState().undo());
    expect(trackSegments()).toHaveLength(1);
    expect(savePunchTake).toHaveBeenCalledTimes(1); // nothing deletes the catalog file
    act(() => useEditorStore.getState().redo());
    expect(trackSegments()).toHaveLength(3);
  });

  it('Discard writes nothing and retains the points for an immediate retry (FR-003)', async () => {
    const user = userEvent.setup();
    renderWithProviders(<TransportBar />);
    await recordToReview(user);
    await user.click(screen.getByRole('button', { name: /discard take/i }));
    expect(fakeSession.discard).toHaveBeenCalled();
    expect(savePunchTake).not.toHaveBeenCalled();
    expect(trackSegments()).toHaveLength(1); // EDL untouched
    expect(useTransportStore.getState().punchRegion()).toEqual({ inFrames: SR, outFrames: 2 * SR });
    expect(useTransportStore.getState().punchStatus).toBe('armed'); // ready to record again
  });

  it('a save failure reports, leaves NO half-splice, and keeps the review open for retry (FR-015)', async () => {
    const user = userEvent.setup();
    savePunchTake.mockRejectedValueOnce(new Error('storage full'));
    renderWithProviders(<TransportBar />);
    await recordToReview(user);
    await user.click(screen.getByRole('button', { name: /keep take/i }));
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(/failed/i));
    expect(trackSegments()).toHaveLength(1); // import-then-commit: no splice on failure
    expect(screen.getByRole('button', { name: /keep take/i })).toBeInTheDocument(); // retry stays possible
    // Retry succeeds.
    await user.click(screen.getByRole('button', { name: /keep take/i }));
    await waitFor(() => expect(trackSegments()).toHaveLength(3));
  });

  it('a punch-session fault is contained: localized error, editor surface stays usable (FR-016/FR-018)', async () => {
    const user = userEvent.setup();
    renderWithProviders(<TransportBar />);
    await armAndMarkRegion(user);
    await user.click(screen.getByRole('button', { name: /arm punch/i }));
    await user.click(screen.getByRole('button', { name: /start punch/i }));
    act(() => sessionCallbacks?.onError(new Error('device lost')));
    expect(screen.getByRole('status')).toHaveTextContent(/failed/i);
    expect(useTransportStore.getState().punchStatus).toBe('idle');
    expect(trackSegments()).toHaveLength(1); // arrangement untouched
    expect(screen.getByRole('toolbar')).toBeInTheDocument(); // the transport (and shell) still render
  });
});

describe('US1 — input device picker (FR-016: optional in-editor picker, default = OS device)', () => {
  it('records from the browser/OS default device when nothing is picked', async () => {
    const user = userEvent.setup();
    renderWithProviders(<TransportBar />);
    await recordToReview(user);
    expect(sessionOptions?.deviceId).toBeNull();
  });

  it('offers a device picker once a track is armed and passes the chosen device to the session', async () => {
    const user = userEvent.setup();
    renderWithProviders(<TransportBar />);
    // No picker before arming (compact idle bar).
    expect(screen.queryByRole('combobox', { name: /device/i })).not.toBeInTheDocument();
    await armAndMarkRegion(user);
    const picker = await screen.findByRole('combobox', { name: /device/i });
    await user.selectOptions(picker, 'mic-usb');
    await user.click(screen.getByRole('button', { name: /arm punch/i }));
    await user.click(screen.getByRole('button', { name: /start punch/i }));
    expect(sessionOptions?.deviceId).toBe('mic-usb');
    // The device is fixed for the ride: the picker is disabled while capturing.
    expect(screen.getByRole('combobox', { name: /device/i })).toBeDisabled();
  });
});

describe('US1 — Editor flag (FR-017)', () => {
  it('renders no punch surface when the Editor flag is off', () => {
    editorFlagEnabled = false;
    renderWithProviders(<TransportBar />);
    expect(screen.queryByRole('button', { name: /set punch in/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /arm punch/i })).not.toBeInTheDocument();
  });
});
