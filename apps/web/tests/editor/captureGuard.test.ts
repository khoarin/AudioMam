import { describe, it, expect } from 'vitest';
import { captureBlocksTracks, isCaptureActive } from '@features/editor/engine/captureGuard';

/**
 * T024 — pure capture-guard predicate (spec 030 US3, FR-011/FR-012): while a punch captures
 * (preroll/recording/postroll), mutations touching the ARMED track are blocked; everything else —
 * and every phase outside capture — is allowed.
 */

describe('isCaptureActive', () => {
  it('is active exactly during preroll, recording, and postroll', () => {
    expect(isCaptureActive('preroll')).toBe(true);
    expect(isCaptureActive('recording')).toBe(true);
    expect(isCaptureActive('postroll')).toBe(true);
    expect(isCaptureActive('idle')).toBe(false);
    expect(isCaptureActive('armed')).toBe(false);
    expect(isCaptureActive('review')).toBe(false);
  });
});

describe('captureBlocksTracks', () => {
  it('blocks a mutation touching the armed track while capturing (delete/move/trim/split/paste/drop/removeTrack)', () => {
    expect(captureBlocksTracks('recording', 0, [0])).toBe(true);
    expect(captureBlocksTracks('preroll', 2, [1, 2])).toBe(true); // any touched lane = armed ⇒ blocked
    expect(captureBlocksTracks('postroll', 1, [1])).toBe(true);
  });

  it('allows mutations on other tracks while capturing (copy/save/drag-in stay live, FR-010/FR-011)', () => {
    expect(captureBlocksTracks('recording', 0, [1])).toBe(false);
    expect(captureBlocksTracks('recording', 0, [1, 2])).toBe(false);
    expect(captureBlocksTracks('recording', 0, [])).toBe(false); // e.g. copy — touches nothing
  });

  it('allows everything when no capture is running (idle/armed/review) or no track is armed', () => {
    expect(captureBlocksTracks('idle', 0, [0])).toBe(false);
    expect(captureBlocksTracks('armed', 0, [0])).toBe(false);
    expect(captureBlocksTracks('review', 0, [0])).toBe(false);
    expect(captureBlocksTracks('recording', null, [0])).toBe(false);
  });
});
