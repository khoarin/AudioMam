import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithProviders } from '../test-utils';
import type { PunchSessionCallbacks, PunchSessionOptions } from '@features/editor/engine/punchSession';

/**
 * T025 — US3 edit-while-recording (spec 030, FR-010/FR-011/FR-012): while one armed track captures
 * a punch take, the rest of the editor stays fully live — copy on other tracks, save (the in-flight
 * take is never part of the committed EDL), drag catalog files onto NON-armed tracks — while
 * armed-track mutations and drops are refused with localized feedback and the capture is never
 * interrupted.
 */

let sessionCallbacks: PunchSessionCallbacks | null = null;
const fakeSession = {
  start: vi.fn(() => {
    sessionCallbacks?.onPhase('preroll');
    return Promise.resolve();
  }),
  stop: vi.fn(),
  take: vi.fn(() => null),
  discard: vi.fn(),
  phase: vi.fn(() => 'recording' as const),
  dispose: vi.fn(),
};
const createPunchSession = vi.fn((_o: PunchSessionOptions, callbacks: PunchSessionCallbacks) => {
  sessionCallbacks = callbacks;
  return fakeSession;
});
vi.mock('@features/editor/engine/punchSession', async (importActual) => ({
  ...(await importActual<typeof import('@features/editor/engine/punchSession')>()),
  createPunchSession: (...a: [PunchSessionOptions, PunchSessionCallbacks]) => createPunchSession(...a),
}));

vi.mock('@features/editor/recording/recordingApi', () => ({
  RECORDINGS_FOLDER_NAME: 'Recordings',
  findOrCreateRecordingsFolder: vi.fn(),
  punchTakeFileName: () => 'punch-test.wav',
  savePunchTake: vi.fn(),
  recordIntoNewFile: vi.fn(),
  attachRecordedMedia: vi.fn(),
}));

const engineMock = { play: vi.fn(() => Promise.resolve()), pause: vi.fn(), resume: vi.fn(), stop: vi.fn(), dispose: vi.fn(), scrub: vi.fn() };
vi.mock('@features/editor/engine/playbackEngine', async (importActual) => ({
  ...(await importActual<typeof import('@features/editor/engine/playbackEngine')>()),
  getPlaybackEngine: () => engineMock,
}));

vi.mock('@features/featureFlags/useFeatureFlag', () => ({
  useFeatureFlag: () => ({ enabled: true, isPending: false }),
}));

const { TransportBar } = await import('@features/editor/panels/TransportBar');
const { useEditorStore } = await import('@features/editor/editorStore');
const { useTransportStore } = await import('@features/editor/transportStore');
const { useSelectionStore } = await import('@features/editor/selectionStore');
const { useClipboardStore } = await import('@features/editor/clipboardStore');
const { serialize } = await import('@features/editor/engine/edl');

const SR = 48_000;

/** Track 0 (armed, punched) and track 1 each carry one 10 s segment. */
function seedEdit(): void {
  act(() => {
    useEditorStore.getState().newEdit();
    useEditorStore.getState().addTrack();
    useEditorStore
      .getState()
      .addSource({ id: 'src-0', durationMs: 10_000, sampleRateHz: SR, name: 'a.wav', format: 'pcm_wav' }, 0);
    useEditorStore
      .getState()
      .addSource({ id: 'src-1', durationMs: 10_000, sampleRateHz: SR, name: 'b.wav', format: 'pcm_wav' }, 1);
  });
}

const track = (i: number) => useEditorStore.getState().edl.tracks[i];

/** Arm track 0, mark [1 s, 2 s), and run the punch into the RECORDING phase. */
async function startCapture(user: ReturnType<typeof userEvent.setup>): Promise<void> {
  act(() => {
    useTransportStore.getState().armTrack(0);
    useTransportStore.getState().seek(SR);
  });
  await user.click(screen.getByRole('button', { name: /set punch in/i }));
  act(() => useTransportStore.getState().seek(2 * SR));
  await user.click(screen.getByRole('button', { name: /set punch out/i }));
  await user.click(screen.getByRole('button', { name: /arm punch/i }));
  await user.click(screen.getByRole('button', { name: /start punch/i }));
  act(() => sessionCallbacks?.onPhase('recording'));
}

beforeEach(() => {
  vi.clearAllMocks();
  sessionCallbacks = null;
  seedEdit();
});

afterEach(() => act(() => useEditorStore.getState().newEdit()));

describe('US3 — the rest of the app stays live during capture (FR-010/FR-011)', () => {
  it('copy on another track, save-state, and drag-in onto a non-armed track all work mid-capture', async () => {
    const user = userEvent.setup();
    renderWithProviders(<TransportBar />);
    await startCapture(user);
    const edlDuringCapture = useEditorStore.getState().edl;

    // Copy a segment on track 1 → clipboard filled, capture untouched.
    act(() => {
      useSelectionStore.setState({ selected: [{ trackIndex: 1, segmentId: track(1).segments[0].id }] });
      useEditorStore.getState().copySelection();
    });
    expect(useClipboardStore.getState().payload?.items).toHaveLength(1);

    // Save serializes the COMMITTED edit only — the in-flight take is not in the EDL (FR-010).
    expect(serialize(useEditorStore.getState().edl)).toBe(serialize(edlDuringCapture));

    // Drag a catalog file onto the NON-armed track → lands as a normal, undoable segment (FR-011).
    act(() =>
      useEditorStore
        .getState()
        .addSource({ id: 'src-2', durationMs: 1000, sampleRateHz: SR, name: 'c.wav', format: 'pcm_wav' }, 1),
    );
    expect(track(1).segments).toHaveLength(2);
    act(() => useEditorStore.getState().undo());
    expect(track(1).segments).toHaveLength(1);

    // Through all of it the capture was never stopped or disposed.
    expect(fakeSession.stop).not.toHaveBeenCalled();
    expect(fakeSession.dispose).not.toHaveBeenCalled();
    expect(useTransportStore.getState().punchStatus).toBe('recording');
  });
});

describe('US3 — armed-track mutations are refused with feedback (FR-011/FR-012)', () => {
  it('refuses a drop onto the armed track (localized feedback; nothing placed)', async () => {
    const user = userEvent.setup();
    renderWithProviders(<TransportBar />);
    await startCapture(user);
    act(() =>
      useEditorStore
        .getState()
        .addSource({ id: 'src-3', durationMs: 1000, sampleRateHz: SR, name: 'd.wav', format: 'pcm_wav' }, 0),
    );
    expect(track(0).segments).toHaveLength(1); // nothing landed on the armed lane
    expect(screen.getByRole('status')).toHaveTextContent(/wait/i); // the armed-busy refusal notice
  });

  it('refuses delete/move/split targeting the armed track; the capture is not corrupted', async () => {
    const user = userEvent.setup();
    renderWithProviders(<TransportBar />);
    await startCapture(user);
    const armedSegmentId = track(0).segments[0].id;

    act(() => {
      useSelectionStore.setState({ selected: [{ trackIndex: 0, segmentId: armedSegmentId }] });
      useEditorStore.getState().deleteSelection();
    });
    expect(track(0).segments).toHaveLength(1); // refused

    act(() => useEditorStore.getState().moveSegmentToTrack(0, armedSegmentId, 1, 0));
    expect(track(0).segments).toHaveLength(1); // refused
    expect(track(1).segments).toHaveLength(1);

    act(() => {
      useTransportStore.getState().setActiveTrack(0);
      useTransportStore.getState().setPlayhead(3 * SR);
      useEditorStore.getState().splitAtPlayhead();
    });
    expect(track(0).segments).toHaveLength(1); // refused

    act(() => useEditorStore.getState().removeTrack(0));
    expect(useEditorStore.getState().edl.tracks).toHaveLength(2); // armed lane not removable mid-capture

    expect(fakeSession.stop).not.toHaveBeenCalled();
    expect(useTransportStore.getState().punchStatus).toBe('recording');
  });

  it('device loss mid-capture reports a localized error; the arrangement is untouched and usable', async () => {
    const user = userEvent.setup();
    renderWithProviders(<TransportBar />);
    await startCapture(user);
    const before = serialize(useEditorStore.getState().edl);
    act(() => sessionCallbacks?.onError(new Error('device lost')));
    expect(screen.getByRole('status')).toHaveTextContent(/failed/i);
    expect(serialize(useEditorStore.getState().edl)).toBe(before);
    // The editor stays usable: a mutation on the (no-longer-capturing) armed lane now succeeds.
    act(() =>
      useEditorStore
        .getState()
        .addSource({ id: 'src-4', durationMs: 1000, sampleRateHz: SR, name: 'e.wav', format: 'pcm_wav' }, 0),
    );
    expect(track(0).segments).toHaveLength(2);
  });
});
