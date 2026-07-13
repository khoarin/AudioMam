import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createRecordingSession } from '@features/editor/engine/recordingSession';

/**
 * T009 — recordingSession context handling (spec 030 Phase 2).
 *
 * Pins the 028 default (no context supplied ⇒ the session creates and owns its own `AudioContext`,
 * closed on dispose) and adds the NEW shared-context contract the punch session needs: a session
 * constructed ON a provided `AudioContext` uses it directly and does NOT close it on dispose (the
 * punch session owns the shared context), and the capture tap reports each block's `playbackTime`
 * so the take can be trimmed on the shared clock (research §1).
 */

vi.mock('@features/editor/platform', () => ({
  requestInput: vi.fn(() =>
    Promise.resolve({
      getTracks: () => [{ stop: vi.fn() }],
      getAudioTracks: () => [{ stop: vi.fn(), getSettings: () => ({}) }],
    } as unknown as MediaStream),
  ),
}));

type ProcessHandler = ((ev: AudioProcessingEvent) => void) | null;

interface FakeCtx {
  ctx: AudioContext;
  closed: () => boolean;
  processor: () => { onaudioprocess: ProcessHandler };
}

function fakeAudioContext(sampleRate = 48_000): FakeCtx {
  let closed = false;
  const node = () => ({ connect: vi.fn(), disconnect: vi.fn(), fftSize: 0, gain: { value: 1 }, getFloatTimeDomainData: vi.fn() });
  const processor = { ...node(), onaudioprocess: null as ProcessHandler };
  const ctx = {
    sampleRate,
    currentTime: 0,
    destination: {},
    createMediaStreamSource: () => ({ ...node(), channelCount: 1 }),
    createChannelSplitter: node,
    createAnalyser: node,
    createGain: node,
    createScriptProcessor: () => processor,
    createBuffer: (ch: number, len: number, sr: number) => ({
      numberOfChannels: ch,
      length: len,
      sampleRate: sr,
      getChannelData: () => new Float32Array(len),
    }),
    createBufferSource: () => ({ ...node(), start: vi.fn(), stop: vi.fn(), buffer: null, onended: null }),
    close: () => {
      closed = true;
      return Promise.resolve();
    },
  } as unknown as AudioContext;
  return { ctx, closed: () => closed, processor: () => processor };
}

const processEvent = (frames: number, playbackTime: number): AudioProcessingEvent =>
  ({
    playbackTime,
    inputBuffer: {
      length: frames,
      numberOfChannels: 1,
      getChannelData: () => new Float32Array(frames),
    },
  }) as unknown as AudioProcessingEvent;

describe('createRecordingSession — context ownership', () => {
  beforeEach(() => vi.clearAllMocks());

  it('creates and owns its own context by default (028 pin): constructed from the Ctor, closed on dispose', async () => {
    const fake = fakeAudioContext(44_100);
    const Ctor = vi.fn(function FakeAudioContext() {
      return fake.ctx;
    }) as unknown as typeof AudioContext;
    const session = await createRecordingSession(null, {}, Ctor);
    expect(Ctor).toHaveBeenCalledTimes(1);
    expect(session.sampleRate).toBe(44_100);
    session.dispose();
    expect(fake.closed()).toBe(true);
  });

  it('NEW: uses a provided AudioContext instance directly and does NOT close it on dispose', async () => {
    const fake = fakeAudioContext(48_000);
    const session = await createRecordingSession(null, {}, fake.ctx);
    expect(session.sampleRate).toBe(48_000);
    session.dispose();
    expect(fake.closed()).toBe(false); // the shared context is owned by the punch session, not us
  });

  it('NEW: the capture tap reports each block playbackTime (shared-clock trim, research §1)', async () => {
    const fake = fakeAudioContext(48_000);
    const onFrame = vi.fn();
    const session = await createRecordingSession(null, { onFrame }, fake.ctx);
    session.beginCapture();
    fake.processor().onaudioprocess?.(processEvent(4096, 1.25));
    expect(onFrame).toHaveBeenCalledTimes(1);
    const [block, playbackTime] = onFrame.mock.calls[0] as [Float32Array[], number];
    expect(block[0]).toHaveLength(4096);
    expect(playbackTime).toBe(1.25);
  });
});
