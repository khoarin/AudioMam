import { describe, it, expect, vi } from 'vitest';
import { render } from '@testing-library/react';
import { computePeaks } from '@features/editor/engine/waveform';
import { WaveformView, drawWaveform, type WaveformDrawContext } from '@features/editor/timeline/WaveformView';

function fakeContext() {
  const fillRect = vi.fn();
  const clearRect = vi.fn();
  const styles: Array<string | CanvasGradient | CanvasPattern> = [];
  let fill: string | CanvasGradient | CanvasPattern = '';
  const ctx = {
    get fillStyle() {
      return fill;
    },
    set fillStyle(value: string | CanvasGradient | CanvasPattern) {
      fill = value;
      styles.push(value);
    },
    clearRect,
    fillRect,
    styles,
  };
  return ctx as unknown as WaveformDrawContext & {
    fillRect: typeof fillRect;
    clearRect: typeof clearRect;
    styles: typeof styles;
  };
}

const peaks = () => computePeaks([Float32Array.from([1, -1, 0.5, -0.5])], 4);

describe('drawWaveform (peak + RMS envelope)', () => {
  it('fills continuous 1px columns for both the peak and RMS layers', () => {
    const ctx = fakeContext();
    drawWaveform(ctx, { peaks: peaks(), width: 100, height: 40, peakColor: 'peak', rmsColor: 'rms' });

    expect(ctx.clearRect).toHaveBeenCalledWith(0, 0, 100, 40);
    // Both layers drawn, in order (peak envelope first, RMS body on top).
    expect(ctx.styles).toContain('peak');
    expect(ctx.styles).toContain('rms');
    // Continuous fill: every rect is exactly 1px wide (a column), not a spaced bar.
    expect(ctx.fillRect.mock.calls.every((c) => c[2] === 1)).toBe(true);
    // 100 peak columns + 100 RMS columns (all buckets have level > 0).
    expect(ctx.fillRect).toHaveBeenCalledTimes(200);
  });

  it('draws an asymmetric peak envelope around the mid-line', () => {
    const ctx = fakeContext();
    // max +1, min -0.5 → the envelope reaches further up than down (asymmetric, like real audio).
    const asymmetric = computePeaks([Float32Array.from([1, -0.5])], 1);
    drawWaveform(ctx, { peaks: asymmetric, width: 100, height: 40, peakColor: 'p', rmsColor: 'r' });

    const [, top, , barHeight] = ctx.fillRect.mock.calls[0] as number[]; // first peak column
    expect(top).toBeLessThan(20); // reaches above mid
    expect(top + barHeight).toBeGreaterThan(20); // and below mid
    expect(20 - top).toBeGreaterThan(top + barHeight - 20); // top extent > bottom extent
  });

  it('draws nothing when width is zero', () => {
    const ctx = fakeContext();
    drawWaveform(ctx, { peaks: peaks(), width: 0, height: 40, peakColor: 'p', rmsColor: 'r' });
    expect(ctx.fillRect).not.toHaveBeenCalled();
  });
});

describe('WaveformView', () => {
  it('renders an accessible canvas', () => {
    const { getByRole } = render(<WaveformView peaks={peaks()} label="Waveform" />);
    const canvas = getByRole('img', { name: 'Waveform' });
    expect(canvas.tagName).toBe('CANVAS');
  });
});
