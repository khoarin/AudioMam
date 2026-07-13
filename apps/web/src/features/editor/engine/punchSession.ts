import { type Edl } from './edlModel';
import { punchProgram, recordedSpan, type PunchRegion, type RecordedSpan } from './punchSchedule';
import {
  createPlaybackEngine,
  type PlaybackEngine,
  type SourceResolver,
} from './playbackEngine';
import {
  createRecordingSession,
  type RecordingSession,
  type RecordingSessionOptions,
  type StereoLevel,
} from './recordingSession';
import { exceedsTakeLimit } from './recorder';

/**
 * The punch capture/playback bridge (Sprint 20, feature 030 — the one new side-effecting module,
 * research §1). Runs REFERENCE PLAYBACK and CAPTURE on one shared `AudioContext` — one clock, so
 * splice alignment is an offset measurement, not cross-clock drift correction — and drives the
 * punch state machine: `idle → preroll → recording (at the in-point) → postroll (auto punch-out at
 * the out-point) → review (keep/discard)`. An early manual Stop during `recording` goes straight to
 * `review` with the span in→stop (no post-roll, FR-002/FR-007); a Stop during `preroll` cancels.
 *
 * The captured take is TRIMMED to the recorded span on the shared clock: frames before
 * `tIn + latencyOffset` are dropped, where `tIn` is the in-point's context time (from the engine's
 * `onStarted` anchor) and `latencyOffset` is the capture latency — injectable, defaulting to the
 * platform-exposed lower bound `baseLatency + outputLatency` until the T001/T033 spike refines it
 * (research §1 spike record). Everything is injectable for tests; production uses the real context,
 * engine, and recording session.
 */

export type PunchPhase = 'idle' | 'preroll' | 'recording' | 'postroll' | 'review';

/** Provisional splice-alignment budget (ms) judged by the T001/T033 spike (research §1). */
export const PUNCH_SPLICE_BUDGET_MS = 20;

/** A punch region whose take would exceed the 2 GiB media cap — refused up front (FR-004). */
export class PunchTooLargeError extends Error {}

export interface PunchTakeResult {
  /** The trimmed take (capture sample rate), spanning exactly the recorded span. */
  channels: Float32Array[];
  sampleRate: number;
  /** The timeline span the take replaces: in→out, or in→stop on an early stop (FR-007). */
  span: RecordedSpan;
}

export interface PunchSessionCallbacks {
  onPhase: (phase: PunchPhase) => void;
  onPositionFrames: (frames: number) => void;
  onError: (error: unknown) => void;
}

export interface PunchSessionDeps {
  createContext?: () => AudioContext;
  createEngine?: (createContext: () => AudioContext) => PlaybackEngine;
  createSession?: (
    deviceId: string | null,
    options: RecordingSessionOptions,
    context: AudioContext,
  ) => Promise<RecordingSession>;
}

export interface PunchSessionOptions {
  edl: Edl;
  armedTrackIndex: number;
  region: PunchRegion;
  resolveSource: SourceResolver;
  /** Input device (browser/OS default when null — Sprint 19 device model). */
  deviceId: string | null;
  /** Capture-latency trim offset (seconds); defaults to `baseLatency + outputLatency` (research §1). */
  latencyOffsetSeconds?: number;
  /**
   * Live tap for the TAKE: invoked with each captured block while the phase is `recording` (the
   * rolls anchor the clock but are not the take) — drives the live punch waveform (spec 030 UX).
   */
  onFrame?: (block: Float32Array[]) => void;
  deps?: PunchSessionDeps;
}

export interface PunchSession {
  /** Acquire input + start the pre-roll. Errors report via `onError` (graceful, FR-016). */
  start: () => Promise<void>;
  /** Stop: cancels in pre-roll; ends the take early in recording; ends the roll in post-roll. */
  stop: () => void;
  /** The trimmed take while in `review`, else null. */
  take: () => PunchTakeResult | null;
  /** Live input level (L/R peak) for the VU meter — zeros until the input is acquired. */
  levels: () => StereoLevel;
  /** Drop the take and release the graph — nothing recorded persists (FR-003). */
  discard: () => void;
  phase: () => PunchPhase;
  /** Release everything (idempotent). Keep flows call this after persisting the take. */
  dispose: () => void;
}

function defaultContext(): AudioContext {
  const Ctor: typeof AudioContext =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  return new Ctor();
}

export function createPunchSession(
  options: PunchSessionOptions,
  callbacks: PunchSessionCallbacks,
): PunchSession {
  const deps = options.deps ?? {};
  const createContext = deps.createContext ?? defaultContext;
  const createEngine = deps.createEngine ?? ((cc) => createPlaybackEngine({ createContext: cc }));
  const createSession =
    deps.createSession ?? ((deviceId, o, ctx) => createRecordingSession(deviceId, o, ctx));

  const timelineRate = options.edl.timeline.sampleRate;
  const program = punchProgram(options.edl, options.armedTrackIndex, options.region);

  let phase: PunchPhase = 'idle';
  let context: AudioContext | null = null;
  let engine: PlaybackEngine | null = null;
  let session: RecordingSession | null = null;
  let takeResult: PunchTakeResult | null = null;
  let t0Clock: number | null = null; // context time at which prerollStartFrames began
  let captureStartClock: number | null = null; // context time of the first captured frame
  let lastPositionFrames = program.prerollStartFrames;
  let disposed = false;

  const setPhase = (next: PunchPhase): void => {
    if (phase === next) return;
    phase = next;
    callbacks.onPhase(next);
  };

  const releaseGraph = (): void => {
    session?.dispose();
    session = null;
    engine?.dispose(); // NOTE: the playback engine also closes the context it was built on
    engine = null;
    const ctx = context;
    context = null;
    // Close only if still open — the engine (or a prior release) may have closed the shared
    // context already, and close() on a closed AudioContext rejects with InvalidStateError.
    if (ctx && ctx.state !== 'closed') {
      void ctx.close().catch(() => {
        /* raced with another close — the context is released either way */
      });
    }
  };

  const fail = (error: unknown): void => {
    takeResult = null;
    engine?.stop();
    releaseGraph();
    setPhase('idle');
    callbacks.onError(error);
  };

  /** Stop capture and trim the take to the recorded span on the shared clock (research §1). */
  const finalize = (stopFrames: number | null): void => {
    if (!session || !context) return;
    const captured = session.stopCapture();
    const span = recordedSpan({ inFrames: program.inFrames, outFrames: program.outFrames }, stopFrames);
    const captureRate = captured.sampleRate;
    const latencyOffset =
      options.latencyOffsetSeconds ??
      ((context.baseLatency ?? 0) + (context.outputLatency ?? 0));
    const tIn = (t0Clock ?? 0) + (program.inFrames - program.prerollStartFrames) / timelineRate;
    const dropFront = Math.max(0, Math.round((tIn + latencyOffset - (captureStartClock ?? t0Clock ?? 0)) * captureRate));
    const spanSeconds = (span.endFrames - span.inFrames) / timelineRate;
    const takeFrames = Math.round(spanSeconds * captureRate);
    takeResult = {
      channels: captured.channels.map((ch) => ch.slice(dropFront, dropFront + takeFrames)),
      sampleRate: captureRate,
      span,
    };
    setPhase('review');
  };

  const onPositionFrames = (frames: number): void => {
    lastPositionFrames = frames;
    callbacks.onPositionFrames(frames);
    if (phase === 'preroll' && frames >= program.inFrames) setPhase('recording');
    if (phase === 'recording' && frames >= program.outFrames) setPhase('postroll'); // auto punch-out
  };

  return {
    async start() {
      if (phase !== 'idle') return;
      try {
        // Refuse up front a region whose take could exceed the 2 GiB cap (worst-case stereo, FR-004).
        const ctx = (context = createContext());
        const expectedFrames = Math.round(
          ((program.outFrames - program.inFrames) / timelineRate) * ctx.sampleRate,
        );
        if (exceedsTakeLimit(expectedFrames, 2)) {
          throw new PunchTooLargeError('The punch region exceeds the 2 GiB take limit.');
        }
        session = await createSession(
          options.deviceId,
          {
            onFrame: (block, playbackTimeSeconds) => {
              // The first block anchors the capture clock: its samples END at playbackTime.
              if (captureStartClock === null) {
                const blockSeconds = (block[0]?.length ?? 0) / (session?.sampleRate ?? ctx.sampleRate);
                captureStartClock = (playbackTimeSeconds ?? ctx.currentTime) - blockSeconds;
              }
              // Forward only the TAKE's blocks (recording phase) to the live-waveform tap.
              if (phase === 'recording') options.onFrame?.(block);
            },
          },
          ctx,
        );
        // Capture runs from the pre-roll on; the take is trimmed to the region afterwards (§1).
        session.beginCapture();
        engine = createEngine(() => ctx);
        setPhase('preroll');
        await engine.play(
          program.edl,
          options.resolveSource,
          {
            startFrames: program.prerollStartFrames,
            rate: 1,
            stopAtFrames: program.postrollEndFrames,
            runToStopAt: true, // a punch over silence still spans its full window
            onStarted: (t0) => {
              t0Clock = t0;
            },
          },
          {
            onPositionFrames,
            onEnded: () => {
              // Post-roll complete (or the whole window played) → review with the full span.
              if (phase === 'recording' || phase === 'postroll') finalize(null);
            },
            onError: fail,
          },
        );
      } catch (error) {
        fail(error);
      }
    },

    stop() {
      if (phase === 'preroll') {
        // Cancel: nothing recorded, points retained upstream.
        engine?.stop();
        releaseGraph();
        setPhase('idle');
        return;
      }
      if (phase === 'recording') {
        // Early stop: the take ends here; no post-roll (FR-002/FR-007).
        engine?.stop();
        finalize(lastPositionFrames);
        return;
      }
      if (phase === 'postroll') {
        // Capture already auto-released at the out-point; just end the roll.
        engine?.stop();
        finalize(null);
      }
    },

    take: () => takeResult,

    levels: () => session?.levels() ?? { left: 0, right: 0 },

    discard() {
      takeResult = null;
      engine?.stop();
      releaseGraph();
      setPhase('idle');
    },

    phase: () => phase,

    dispose() {
      if (disposed) return;
      disposed = true;
      takeResult = null;
      engine?.stop();
      releaseGraph();
    },
  };
}
