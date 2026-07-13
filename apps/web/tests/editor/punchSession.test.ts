import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  createPunchSession,
  PunchTooLargeError,
  type PunchSession,
  type PunchSessionCallbacks,
} from '@features/editor/engine/punchSession';
import type { PlaybackCallbacks, PlayOptions, PlaybackEngine, SourceResolver } from '@features/editor/engine/playbackEngine';
import type { RecordingSession, RecordingSessionOptions } from '@features/editor/engine/recordingSession';
import type { Edl } from '@features/editor/engine/edlModel';

/**
 * T008 — punch session state machine (spec 030 US1, FR-002/FR-007/FR-015/FR-016).
 *
 * All Web Audio injected: a fake context, a fake capture session, and a fake playback engine whose
 * captured callbacks the tests drive. Timeline sampleRate 1000 (1000 frames = 1 s); capture rate
 * 1000 as well so trim math reads directly in ms.
 */

const SR = 1000;

const edl = (): Edl => ({
  version: 7, // current envelope (v7, Sprint 22)
  timeline: { sampleRate: SR },
  tracks: [
    {
      id: 'track-0',
      index: 0,
      segments: [
        { id: 'a', sourceFileId: 'f1', sourceInFrames: 0, sourceOutFrames: 10_000, positionFrames: 0 },
      ],
    },
  ],
});

const REGION = { inFrames: 4000, outFrames: 6000 };
const resolveSource: SourceResolver = () => ({ url: 'blob:x', format: 'pcm_wav' });

interface Fakes {
  ctx: AudioContext;
  engine: PlaybackEngine & { play: ReturnType<typeof vi.fn>; stop: ReturnType<typeof vi.fn> };
  playCalls: () => { options: PlayOptions; callbacks: PlaybackCallbacks };
  session: RecordingSession & { dispose: ReturnType<typeof vi.fn>; stopCapture: ReturnType<typeof vi.fn> };
  sessionOptions: () => RecordingSessionOptions;
  createSession: ReturnType<typeof vi.fn>;
}

/** Captured take: 8000 frames whose sample value = its index, so trim offsets are directly visible. */
function makeFakes(captureFrames = 8000): Fakes {
  // Mirrors the real AudioContext: close() flips state and REJECTS when already closed.
  const ctxState = { state: 'running' as AudioContextState };
  const close = vi.fn(() => {
    if (ctxState.state === 'closed') return Promise.reject(new Error('Cannot close a closed AudioContext.'));
    ctxState.state = 'closed';
    return Promise.resolve();
  });
  const ctx = {
    sampleRate: SR,
    currentTime: 0.5,
    baseLatency: 0.01,
    outputLatency: 0.02,
    get state() {
      return ctxState.state;
    },
    close,
  } as unknown as AudioContext;
  let captured: { options: PlayOptions; callbacks: PlaybackCallbacks } | null = null;
  const engine = {
    play: vi.fn((_edl: Edl, _r: SourceResolver, options: PlayOptions, callbacks: PlaybackCallbacks) => {
      captured = { options, callbacks };
      return Promise.resolve();
    }),
    scrub: vi.fn(),
    pause: vi.fn(),
    resume: vi.fn(),
    stop: vi.fn(),
    dispose: vi.fn(),
  };
  const data = new Float32Array(captureFrames);
  for (let i = 0; i < data.length; i++) data[i] = i;
  let opts: RecordingSessionOptions = {};
  const session = {
    sampleRate: SR,
    levels: () => ({ left: 0, right: 0 }),
    beginCapture: vi.fn(),
    pause: vi.fn(),
    resume: vi.fn(),
    isCapturing: () => true,
    isPaused: () => false,
    hasCapture: () => true,
    capturedFrames: () => captureFrames,
    stopCapture: vi.fn(() => ({ channels: [data], sampleRate: SR })),
    play: vi.fn(),
    stopPlay: vi.fn(),
    isPlaying: () => false,
    dispose: vi.fn(),
  };
  const createSession = vi.fn((_d: string | null, o: RecordingSessionOptions) => {
    opts = o;
    return Promise.resolve(session);
  });
  return {
    ctx,
    engine: engine as unknown as Fakes['engine'],
    playCalls: () => {
      if (!captured) throw new Error('engine.play not called');
      return captured;
    },
    session: session as unknown as Fakes['session'],
    sessionOptions: () => opts,
    createSession,
  };
}

function makeSession(
  f: Fakes,
  callbacks: PunchSessionCallbacks,
  overrides: { region?: { inFrames: number; outFrames: number }; latencyOffsetSeconds?: number } = {},
): PunchSession {
  return createPunchSession(
    {
      edl: edl(),
      armedTrackIndex: 0,
      region: overrides.region ?? REGION,
      resolveSource,
      deviceId: null,
      latencyOffsetSeconds: overrides.latencyOffsetSeconds ?? 0.03,
      deps: {
        createContext: () => f.ctx,
        createEngine: () => f.engine,
        createSession: f.createSession,
      },
    },
    callbacks,
  );
}

const phases = (): { onPhase: ReturnType<typeof vi.fn>; onPositionFrames: ReturnType<typeof vi.fn>; onError: ReturnType<typeof vi.fn> } => ({
  onPhase: vi.fn(),
  onPositionFrames: vi.fn(),
  onError: vi.fn(),
});

/** Drive a started session to a phase by feeding engine position callbacks. */
async function startToRecording(f: Fakes, cb: ReturnType<typeof phases>): Promise<PunchSession> {
  const s = makeSession(f, cb);
  await s.start();
  const { callbacks, options } = f.playCalls();
  options.onStarted?.(1.0, options.startFrames); // engine anchor: t0 = 1.0 on the shared clock
  f.sessionOptions().onFrame?.([new Float32Array(100)], 1.05); // first captured block ends at 1.05
  callbacks.onPositionFrames(3000); // pre-roll
  callbacks.onPositionFrames(4000); // in-point → capture engages
  return s;
}

describe('punch session — state machine', () => {
  beforeEach(() => vi.clearAllMocks());

  it('runs preroll → recording (at in) → postroll (at out, auto punch-out) → review (on end)', async () => {
    const f = makeFakes();
    const cb = phases();
    const s = makeSession(f, cb);
    await s.start();
    expect(s.phase()).toBe('preroll');
    // Reference playback covers pre-roll → post-roll on the punch program.
    const { options, callbacks } = f.playCalls();
    expect(options.startFrames).toBe(2000); // in − 2 s
    expect(options.stopAtFrames).toBe(8000); // out + 2 s (content-clamped)
    expect(options.runToStopAt).toBe(true); // a punch over silence still runs the full window
    callbacks.onPositionFrames(3000);
    expect(s.phase()).toBe('preroll');
    callbacks.onPositionFrames(4200);
    expect(s.phase()).toBe('recording');
    callbacks.onPositionFrames(6100); // past the out-point → auto punch-out
    expect(s.phase()).toBe('postroll');
    callbacks.onEnded();
    expect(s.phase()).toBe('review');
    expect(cb.onPhase.mock.calls.map((c) => c[0])).toEqual(['preroll', 'recording', 'postroll', 'review']);
    // Position forwarded for the playhead.
    expect(cb.onPositionFrames).toHaveBeenCalledWith(3000);
  });

  it('trims the take to the region with the latency offset on the shared clock', async () => {
    const f = makeFakes();
    const cb = phases();
    const s = await startToRecording(f, cb);
    const { callbacks } = f.playCalls();
    callbacks.onPositionFrames(6001);
    callbacks.onEnded();
    const take = s.take();
    expect(take).not.toBeNull();
    // tIn = t0 + (in − prerollStart)/SR = 1.0 + 2 s = 3.0; captureStart = 1.05 − 100/1000 = 0.95.
    // dropFront = (3.0 + 0.03 − 0.95) × 1000 = 2080; span = out − in = 2000 frames.
    expect(take?.channels[0][0]).toBe(2080);
    expect(take?.channels[0]).toHaveLength(2000);
    expect(take?.span).toEqual({ inFrames: 4000, endFrames: 6000 });
    expect(take?.sampleRate).toBe(SR);
    expect(f.session.stopCapture).toHaveBeenCalledTimes(1);
  });

  it('an early Stop during recording ends the take at the stop position (no post-roll)', async () => {
    const f = makeFakes();
    const cb = phases();
    const s = await startToRecording(f, cb);
    const { callbacks } = f.playCalls();
    callbacks.onPositionFrames(5000);
    s.stop();
    expect(f.engine.stop).toHaveBeenCalled();
    expect(s.phase()).toBe('review'); // straight to review — no post-roll on early stop (FR-002)
    const take = s.take();
    expect(take?.span).toEqual({ inFrames: 4000, endFrames: 5000 });
    expect(take?.channels[0]).toHaveLength(1000);
  });

  it('a Stop during post-roll just ends the roll early (capture already released, full span)', async () => {
    const f = makeFakes();
    const cb = phases();
    const s = await startToRecording(f, cb);
    const { callbacks } = f.playCalls();
    callbacks.onPositionFrames(6050); // → postroll
    s.stop();
    expect(s.phase()).toBe('review');
    expect(s.take()?.span).toEqual({ inFrames: 4000, endFrames: 6000 });
  });

  it('a Stop during pre-roll cancels the punch (nothing recorded)', async () => {
    const f = makeFakes();
    const cb = phases();
    const s = makeSession(f, cb);
    await s.start();
    f.playCalls().callbacks.onPositionFrames(3000);
    s.stop();
    expect(s.phase()).toBe('idle');
    expect(s.take()).toBeNull();
    expect(f.engine.stop).toHaveBeenCalled();
    expect(f.session.dispose).toHaveBeenCalled();
  });

  it('discard drops the take and releases the graph — nothing persists (FR-003)', async () => {
    const f = makeFakes();
    const cb = phases();
    const s = await startToRecording(f, cb);
    const { callbacks } = f.playCalls();
    callbacks.onPositionFrames(6001);
    callbacks.onEnded();
    expect(s.phase()).toBe('review');
    s.discard();
    expect(s.phase()).toBe('idle');
    expect(s.take()).toBeNull();
    expect(f.session.dispose).toHaveBeenCalled();
  });

  it('fails gracefully when input access is refused: onError, idle, arrangement untouched (FR-016)', async () => {
    const f = makeFakes();
    f.createSession.mockRejectedValueOnce(new Error('denied'));
    const cb = phases();
    const s = makeSession(f, cb);
    await s.start();
    expect(cb.onError).toHaveBeenCalledTimes(1);
    expect(s.phase()).toBe('idle');
    expect(f.engine.play).not.toHaveBeenCalled();
  });

  it('fails gracefully on a mid-punch engine error: onError, idle, capture released', async () => {
    const f = makeFakes();
    const cb = phases();
    const s = await startToRecording(f, cb);
    f.playCalls().callbacks.onError(new Error('device lost'));
    expect(cb.onError).toHaveBeenCalledTimes(1);
    expect(s.phase()).toBe('idle');
    expect(s.take()).toBeNull();
    expect(f.session.dispose).toHaveBeenCalled();
  });

  it('refuses up front a region whose take would exceed the 2 GiB cap (warn-and-stop, FR-004)', async () => {
    const f = makeFakes();
    const cb = phases();
    // 600M timeline frames at capture rate 1000 ≈ 600M capture frames → > 2 GiB at 16-bit stereo.
    const s = makeSession(f, cb, { region: { inFrames: 0, outFrames: 600_000_000 } });
    await s.start();
    expect(cb.onError).toHaveBeenCalledTimes(1);
    expect(cb.onError.mock.calls[0][0]).toBeInstanceOf(PunchTooLargeError);
    expect(s.phase()).toBe('idle');
    expect(f.engine.play).not.toHaveBeenCalled();
  });

  it('forwards capture blocks to options.onFrame ONLY while recording (the take, not the rolls)', async () => {
    const f = makeFakes();
    const cb = phases();
    const onFrame = vi.fn();
    const s = createPunchSession(
      {
        edl: edl(),
        armedTrackIndex: 0,
        region: REGION,
        resolveSource,
        deviceId: null,
        latencyOffsetSeconds: 0.03,
        onFrame,
        deps: { createContext: () => f.ctx, createEngine: () => f.engine, createSession: f.createSession },
      },
      cb,
    );
    await s.start();
    const { callbacks, options } = f.playCalls();
    options.onStarted?.(1.0, options.startFrames);
    const tap = f.sessionOptions().onFrame;
    tap?.([new Float32Array(100)], 1.05); // pre-roll block: anchors the clock, NOT forwarded
    expect(onFrame).not.toHaveBeenCalled();
    callbacks.onPositionFrames(4200); // → recording
    const block = [new Float32Array(100)];
    tap?.(block, 3.1);
    expect(onFrame).toHaveBeenCalledTimes(1);
    expect(onFrame).toHaveBeenCalledWith(block);
    callbacks.onPositionFrames(6100); // → postroll (auto punch-out)
    tap?.([new Float32Array(100)], 5.2);
    expect(onFrame).toHaveBeenCalledTimes(1); // post-roll blocks are not the take
  });

  it('levels() delegates to the capture session (zeros before start) for the live VU', async () => {
    const f = makeFakes();
    Object.assign(f.session, { levels: () => ({ left: 0.5, right: 0.25 }) });
    const cb = phases();
    const s = makeSession(f, cb);
    expect(s.levels()).toEqual({ left: 0, right: 0 }); // nothing acquired yet
    await s.start();
    expect(s.levels()).toEqual({ left: 0.5, right: 0.25 });
  });

  it('dispose releases the capture session and the engine (idempotent)', async () => {
    const f = makeFakes();
    const cb = phases();
    const s = await startToRecording(f, cb);
    s.dispose();
    s.dispose();
    expect(f.session.dispose).toHaveBeenCalled();
    expect(f.engine.dispose).toHaveBeenCalled();
    expect(f.ctx.close).toHaveBeenCalled();
  });

  it('never double-closes the shared context (the engine may have closed it first)', async () => {
    const f = makeFakes();
    // The REAL playback engine closes the context it was built on during dispose().
    (f.engine.dispose as ReturnType<typeof vi.fn>).mockImplementation(() => void f.ctx.close());
    const cb = phases();
    const s = await startToRecording(f, cb);
    s.dispose(); // must not throw and must not close() the already-closed context again
    expect(f.ctx.close).toHaveBeenCalledTimes(1);
    // Give any stray rejected close() promise a tick to surface — there must be none.
    await new Promise((r) => setTimeout(r, 0));
  });
});
