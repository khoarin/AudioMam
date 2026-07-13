import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithProviders } from '../test-utils';
import type { PunchSessionCallbacks, PunchSessionOptions } from '@features/editor/engine/punchSession';

/**
 * Live monitoring during a punch (spec 030 follow-up): while the take records, the punch region on
 * the timeline shows the LIVE scrolling waveform of the capture (like the 028 record dialog), and
 * the editor's meter bridge switches to a LIVE stereo VU driven by the input. Both disappear when
 * the ride ends.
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
  phase: vi.fn(() => 'recording' as const),
  levels: vi.fn(() => ({ left: 0.5, right: 0.25 })),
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

const engineMock = {
  play: vi.fn(() => Promise.resolve()),
  pause: vi.fn(),
  resume: vi.fn(),
  stop: vi.fn(),
  dispose: vi.fn(),
  scrub: vi.fn(),
  levels: vi.fn(() => ({ left: 0.8, right: 0.6 })),
};
vi.mock('@features/editor/engine/playbackEngine', async (importActual) => ({
  ...(await importActual<typeof import('@features/editor/engine/playbackEngine')>()),
  getPlaybackEngine: () => engineMock,
}));

vi.mock('@features/featureFlags/useFeatureFlag', () => ({
  useFeatureFlag: () => ({ enabled: true, isPending: false }),
}));

const { TransportBar } = await import('@features/editor/panels/TransportBar');
const { PunchRegionOverlay } = await import('@features/editor/timeline/PunchRegionOverlay');
const { MeterBridge } = await import('@features/editor/meters/MeterBridge');
const { useEditorStore } = await import('@features/editor/editorStore');
const { useTransportStore } = await import('@features/editor/transportStore');

const SR = 48_000;

function seedEdit(): void {
  act(() => {
    useEditorStore.getState().newEdit();
    useEditorStore
      .getState()
      .addSource({ id: 'src-1', durationMs: 10_000, sampleRateHz: SR, name: 'src.wav', format: 'pcm_wav' }, 0);
  });
}

async function startRecording(user: ReturnType<typeof userEvent.setup>): Promise<void> {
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
  sessionOptions = null;
  sessionCallbacks = null;
  seedEdit();
});

afterEach(() => act(() => useEditorStore.getState().newEdit()));

describe('live punch monitoring — waveform in the region + VU in the meter bridge', () => {
  it('shows nothing live while idle: no punch waveform, meter bridge at its resting readings', () => {
    renderWithProviders(
      <>
        <TransportBar />
        <PunchRegionOverlay sampleRate={SR} pxPerSecond={50} />
        <MeterBridge />
      </>,
    );
    expect(document.querySelector('[data-slot="punch-live-waveform"]')).not.toBeInTheDocument();
    // A LIVE meter bridge sits at silence when nothing plays or records (no fake resting levels).
    const meters = screen.getAllByRole('meter');
    expect(meters.map((m) => m.getAttribute('aria-valuenow'))).toEqual(['0', '0']);
  });

  it('while the transport PLAYS, the bridge meters the playback output (master levels)', async () => {
    renderWithProviders(<MeterBridge />);
    act(() => useTransportStore.getState().setStatus('playing'));
    // The rAF poll picks up the engine's master output levels (0.8 / 0.6).
    await waitFor(() => {
      const meters = screen.getAllByRole('meter');
      expect(meters.map((m) => m.getAttribute('aria-valuenow'))).toEqual(['80', '60']);
    });
    act(() => useTransportStore.getState().setStatus('stopped'));
    await waitFor(() => {
      const meters = screen.getAllByRole('meter');
      expect(meters.map((m) => m.getAttribute('aria-valuenow'))).toEqual(['0', '0']);
    });
  });

  it('while recording, the region shows the live capture waveform fed by the session tap', async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <>
        <TransportBar />
        <PunchRegionOverlay sampleRate={SR} pxPerSecond={50} />
        <MeterBridge />
      </>,
    );
    await startRecording(user);
    // The capture tap feeds a block (as the session would) → the live waveform band renders.
    act(() => sessionOptions?.onFrame?.([new Float32Array(4096).fill(0.4)]));
    const band = document.querySelector('[data-slot="punch-live-waveform"]');
    expect(band).toBeInTheDocument();
    expect(band?.querySelector('[data-slot="waveform-view"]')).toBeInTheDocument();
  });

  it('while recording, the SAME bridge LevelMeters go live with the input levels (reuse, §I)', async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <>
        <TransportBar />
        <MeterBridge />
      </>,
    );
    await startRecording(user);
    // The rAF poll picks up the session's live levels (0.5 / 0.25) on the existing meters.
    await waitFor(() => {
      const meters = screen.getAllByRole('meter');
      expect(meters.map((m) => m.getAttribute('aria-valuenow'))).toEqual(['50', '25']);
    });
  });

  it('discarding the take removes the live waveform and returns the meter bridge to rest', async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <>
        <TransportBar />
        <PunchRegionOverlay sampleRate={SR} pxPerSecond={50} />
        <MeterBridge />
      </>,
    );
    await startRecording(user);
    act(() => {
      sessionCallbacks?.onPhase('postroll');
      sessionCallbacks?.onPhase('review');
    });
    await user.click(screen.getByRole('button', { name: /discard take/i }));
    expect(document.querySelector('[data-slot="punch-live-waveform"]')).not.toBeInTheDocument();
    // The bridge meters return to silence.
    const meters = screen.getAllByRole('meter');
    expect(meters.map((m) => m.getAttribute('aria-valuenow'))).toEqual(['0', '0']);
  });
});
