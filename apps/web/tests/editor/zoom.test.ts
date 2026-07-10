import { describe, it, expect } from 'vitest';
import {
  MAX_PX_PER_SECOND,
  MIN_PX_PER_SECOND,
  ZOOM_FACTOR,
  anchorScrollLeft,
  fitAll,
  zoomIn,
  zoomOut,
} from '@features/editor/engine/zoom';

describe('zoom steps', () => {
  it('zooms in and out by the factor', () => {
    expect(zoomIn(50)).toBeCloseTo(50 * ZOOM_FACTOR);
    expect(zoomOut(50)).toBeCloseTo(50 / ZOOM_FACTOR);
  });

  it('clamps to sane bounds', () => {
    expect(zoomOut(MIN_PX_PER_SECOND)).toBe(MIN_PX_PER_SECOND);
    expect(zoomIn(MAX_PX_PER_SECOND)).toBe(MAX_PX_PER_SECOND);
  });
});

describe('fitAll', () => {
  it('scales the whole edit to the viewport width', () => {
    expect(fitAll(10, 1000)).toBeCloseTo(100); // 1000px / 10s
  });
  it('treats a sub-1s / empty edit as 1 s', () => {
    expect(fitAll(0, 500)).toBeCloseTo(500);
  });
});

describe('anchorScrollLeft', () => {
  it('keeps the anchored second under the same viewport pixel', () => {
    // Anchor at t=4s, currently at 50px/s with scrollLeft 100 → viewport offset = 4*50-100 = 100px.
    // After zooming to 100px/s, scrollLeft must keep t=4s at 100px: 4*100-100 = 300.
    expect(anchorScrollLeft(4, 50, 100, 100)).toBe(300);
  });
  it('never returns a negative scroll', () => {
    expect(anchorScrollLeft(0, 50, 100, 0)).toBe(0);
  });
});
