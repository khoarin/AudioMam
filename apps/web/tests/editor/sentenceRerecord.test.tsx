import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithProviders } from '../test-utils';
import type { PunchSessionCallbacks, PunchSessionOptions } from '@features/editor/engine/punchSession';

/**
 * T021 — US2 sentence re-record (spec 030, FR-008/FR-009): one gesture — the punch region derives
 * from the CURRENT SELECTION (a selected segment, or a transport range selection), the selection's
 * track AUTO-ARMS (disarming any other, exactly-one rule), and the ride starts straight away (no
 * manual arming step). Disabled with no / zero-length selection; a locked selection is refused.
 */

let sessionOptions: PunchSessionOptions | null = null;
let sessionCallbacks: PunchSessionCallbacks | null = null;
const fakeSession = {
  start: vi.fn(() => {
    sessionCallbacks?.onPhase('preroll');
    return Promise.resolve();
  }),
  stop: vi.fn(),
  take: vi.fn(() => null),
  discard: vi.fn(),
  phase: vi.fn(() => 'preroll' as const),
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
const { SegmentActions } = await import('@features/editor/panels/SegmentActions');
const { SelectionControls } = await import('@features/editor/panels/SelectionControls');
const { useEditorStore } = await import('@features/editor/editorStore');
const { useTransportStore } = await import('@features/editor/transportStore');
const { useSelectionStore } = await import('@features/editor/selectionStore');

const SR = 48_000;

/** Two tracks: a 10 s source segment on track 0; track 1 empty. */
function seedEdit(): void {
  act(() => {
    useEditorStore.getState().newEdit();
    useEditorStore.getState().addTrack();
    useEditorStore
      .getState()
      .addSource({ id: 'src-1', durationMs: 10_000, sampleRateHz: SR, name: 'src.wav', format: 'pcm_wav' }, 0);
  });
}

const segment = () => useEditorStore.getState().edl.tracks[0].segments[0];

beforeEach(() => {
  vi.clearAllMocks();
  sessionOptions = null;
  sessionCallbacks = null;
  seedEdit();
});

afterEach(() => act(() => useEditorStore.getState().newEdit()));

describe('US2 — re-record from a selected segment', () => {
  it('auto-arms the segment track (disarming any other), derives the region, and starts the ride', async () => {
    const user = userEvent.setup();
    act(() => {
      useTransportStore.getState().armTrack(1); // a DIFFERENT track is armed
      useSelectionStore.setState({ selected: [{ trackIndex: 0, segmentId: segment().id }] });
    });
    renderWithProviders(
      <>
        <TransportBar />
        <SegmentActions />
      </>,
    );
    await user.click(screen.getByRole('button', { name: /re-record/i }));
    // Auto-arm switched to the selection's track (exactly-one rule).
    expect(useTransportStore.getState().armedTrackIndex).toBe(0);
    // Region = the segment's span; the ride started with no manual arming step.
    expect(createPunchSession).toHaveBeenCalledTimes(1);
    expect(sessionOptions?.armedTrackIndex).toBe(0);
    expect(sessionOptions?.region).toEqual({ inFrames: 0, outFrames: 10 * SR });
    expect(fakeSession.start).toHaveBeenCalled();
    expect(useTransportStore.getState().punchStatus).toBe('preroll');
  });

  it('is disabled for a locked selected segment (FR-006/FR-009)', async () => {
    act(() => {
      useSelectionStore.setState({ selected: [{ trackIndex: 0, segmentId: segment().id }] });
      useEditorStore.getState().setSelectionLocked(true);
    });
    renderWithProviders(<SegmentActions />);
    expect(screen.getByRole('button', { name: /re-record/i })).toBeDisabled();
  });

  it('renders no re-record action at all without a selection (FR-009)', () => {
    renderWithProviders(
      <>
        <SegmentActions />
        <SelectionControls />
      </>,
    );
    expect(screen.queryByRole('button', { name: /re-record/i })).not.toBeInTheDocument();
  });
});

describe('US2 — re-record from a transport range selection', () => {
  it('derives the region from the range on the active track and starts immediately', async () => {
    const user = userEvent.setup();
    act(() => {
      useTransportStore.getState().setActiveTrack(0);
      useTransportStore.getState().setSelection({ inFrames: SR, outFrames: 2 * SR });
    });
    renderWithProviders(
      <>
        <TransportBar />
        <SelectionControls />
      </>,
    );
    await user.click(screen.getByRole('button', { name: /re-record/i }));
    expect(useTransportStore.getState().armedTrackIndex).toBe(0);
    expect(sessionOptions?.region).toEqual({ inFrames: SR, outFrames: 2 * SR });
    expect(fakeSession.start).toHaveBeenCalled();
  });

  it('is disabled for a zero-length (point) selection (FR-009)', () => {
    act(() => useTransportStore.getState().setSelection({ inFrames: SR, outFrames: SR }));
    renderWithProviders(<SelectionControls />);
    expect(screen.getByRole('button', { name: /re-record/i })).toBeDisabled();
  });
});
