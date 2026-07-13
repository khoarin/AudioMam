import { describe, it, expect, beforeEach } from 'vitest';
import { useTransportStore } from '@features/editor/transportStore';
import type { Edl, Segment } from '@features/editor/engine/edlModel';

/**
 * T004 — transport punch state (spec 030 US1, FR-001).
 *
 * Runtime view state only: armed track (exactly one), pending in/out points (set at the playhead),
 * and the punch status — all off the undo stack, cleared on `reset`.
 */

const edlWith = (segs: Array<Partial<Segment> & { id: string; pos: number; len: number }>): Edl => ({
  version: 6, // current envelope (v6, Sprint 21)
  timeline: { sampleRate: 1000 },
  tracks: [
    {
      id: 'track-0',
      index: 0,
      segments: segs.map((s) => ({
        id: s.id,
        sourceFileId: 'f1',
        sourceInFrames: 0,
        sourceOutFrames: s.len,
        positionFrames: s.pos,
        ...(s.locked ? { locked: true } : {}),
      })),
    },
  ],
});

const plain = edlWith([{ id: 'a', pos: 0, len: 10_000 }]);
const locked = edlWith([{ id: 'lk', pos: 0, len: 10_000, locked: true }]);

describe('transport punch state', () => {
  beforeEach(() => {
    useTransportStore.getState().reset();
  });

  it('starts idle with no armed track and no points', () => {
    const s = useTransportStore.getState();
    expect(s.armedTrackIndex).toBeNull();
    expect(s.punchInFrames).toBeNull();
    expect(s.punchOutFrames).toBeNull();
    expect(s.punchStatus).toBe('idle');
  });

  it('arms exactly one track at a time — arming another disarms the previous', () => {
    useTransportStore.getState().armTrack(1);
    expect(useTransportStore.getState().armedTrackIndex).toBe(1);
    useTransportStore.getState().armTrack(2);
    expect(useTransportStore.getState().armedTrackIndex).toBe(2);
  });

  it('setPunchIn/setPunchOut are no-ops when no track is armed (FR-001)', () => {
    useTransportStore.getState().seek(500);
    useTransportStore.getState().setPunchIn();
    useTransportStore.getState().setPunchOut();
    expect(useTransportStore.getState().punchInFrames).toBeNull();
    expect(useTransportStore.getState().punchOutFrames).toBeNull();
  });

  it('drops each point at the current playhead and re-sets on re-invoke', () => {
    useTransportStore.getState().armTrack(0);
    useTransportStore.getState().seek(500);
    useTransportStore.getState().setPunchIn();
    useTransportStore.getState().seek(1500);
    useTransportStore.getState().setPunchOut();
    expect(useTransportStore.getState().punchInFrames).toBe(500);
    expect(useTransportStore.getState().punchOutFrames).toBe(1500);
    // Re-set the in-point at a new playhead position.
    useTransportStore.getState().seek(800);
    useTransportStore.getState().setPunchIn();
    expect(useTransportStore.getState().punchInFrames).toBe(800);
  });

  it('punchRegion normalizes so the earlier point is the in-point', () => {
    useTransportStore.getState().armTrack(0);
    useTransportStore.getState().seek(2000);
    useTransportStore.getState().setPunchIn();
    useTransportStore.getState().seek(1000);
    useTransportStore.getState().setPunchOut();
    expect(useTransportStore.getState().punchRegion()).toEqual({ inFrames: 1000, outFrames: 2000 });
  });

  it('punchRegion is null when a point is missing or the span is zero-length', () => {
    useTransportStore.getState().armTrack(0);
    expect(useTransportStore.getState().punchRegion()).toBeNull();
    useTransportStore.getState().seek(1000);
    useTransportStore.getState().setPunchIn();
    expect(useTransportStore.getState().punchRegion()).toBeNull(); // only in set
    useTransportStore.getState().setPunchOut(); // same playhead ⇒ zero-length
    expect(useTransportStore.getState().punchRegion()).toBeNull();
  });

  it('armPunch requires an armed track, both points, a non-zero span, and no locked overlap', () => {
    const s = useTransportStore.getState;
    // No armed track / no points:
    expect(s().armPunch(plain)).toBe(false);
    s().armTrack(0);
    expect(s().armPunch(plain)).toBe(false); // no points
    s().seek(1000);
    s().setPunchIn();
    expect(s().armPunch(plain)).toBe(false); // out missing
    s().seek(3000);
    s().setPunchOut();
    // Locked overlap refuses (FR-006) and stays idle:
    expect(s().armPunch(locked)).toBe(false);
    expect(s().punchStatus).toBe('idle');
    // Valid gate arms:
    expect(s().armPunch(plain)).toBe(true);
    expect(s().punchStatus).toBe('armed');
  });

  it('exposes punch status transitions for the session to drive', () => {
    useTransportStore.getState().setPunchStatus('preroll');
    expect(useTransportStore.getState().punchStatus).toBe('preroll');
    useTransportStore.getState().setPunchStatus('recording');
    useTransportStore.getState().setPunchStatus('postroll');
    useTransportStore.getState().setPunchStatus('review');
    expect(useTransportStore.getState().punchStatus).toBe('review');
  });

  it('disarming clears the pending points and returns to idle', () => {
    const s = useTransportStore.getState;
    s().armTrack(0);
    s().seek(1000);
    s().setPunchIn();
    s().seek(2000);
    s().setPunchOut();
    s().disarmTrack();
    expect(s().armedTrackIndex).toBeNull();
    expect(s().punchInFrames).toBeNull();
    expect(s().punchOutFrames).toBeNull();
    expect(s().punchStatus).toBe('idle');
  });

  it('reset clears all punch state (new edit / load)', () => {
    const s = useTransportStore.getState;
    s().armTrack(1);
    s().seek(1000);
    s().setPunchIn();
    s().seek(2000);
    s().setPunchOut();
    s().setPunchStatus('review');
    s().reset();
    expect(s().armedTrackIndex).toBeNull();
    expect(s().punchInFrames).toBeNull();
    expect(s().punchOutFrames).toBeNull();
    expect(s().punchStatus).toBe('idle');
  });
});
