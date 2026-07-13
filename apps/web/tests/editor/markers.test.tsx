import { describe, expect, it, vi } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithProviders } from '../test-utils';
import { SegmentBlock } from '@features/editor/timeline/SegmentBlock';
import type { Segment } from '@features/editor/engine/edl';

/**
 * Sprint 19 (feature 027) T043/T044a (US4) — segment-relative marker glyphs on the segment block and
 * navigation (seek the playhead to a marker). Marker EDL geometry (add/remove/split/trim) is covered
 * by edlModelV5.test.ts and recordingKeep.test.ts; this covers the rendered UI (FR-016).
 */

const SR = 48_000;

const segment: Segment = {
  id: 'rec-1',
  sourceFileId: 'file-1',
  sourceInFrames: 0,
  sourceOutFrames: 48_000, // 1 s → 50 px wide at the default scale
  positionFrames: 1_000,
  markers: [
    { frameInSource: 24_000, name: 'flub' }, // halfway
    { frameInSource: 12_000 }, // unnamed
  ],
};

describe('SegmentBlock markers (US4)', () => {
  it('renders a glyph per marker with its name (or a default label)', () => {
    renderWithProviders(<SegmentBlock segment={segment} sampleRate={SR} label="take" onNavigateMarker={() => {}} />);
    expect(screen.getByRole('button', { name: 'flub' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Marker' })).toBeInTheDocument();
  });

  it('clicking a marker seeks the playhead to its timeline position', async () => {
    const user = userEvent.setup();
    const onNavigate = vi.fn();
    renderWithProviders(<SegmentBlock segment={segment} sampleRate={SR} label="take" onNavigateMarker={onNavigate} />);

    await user.click(screen.getByRole('button', { name: 'flub' }));
    // project frame = positionFrames + (frameInSource - sourceInFrames) = 1000 + 24000
    expect(onNavigate).toHaveBeenCalledWith(25_000);
  });

  it('renders static (non-interactive) ticks when navigation is not wired', () => {
    const { container } = renderWithProviders(<SegmentBlock segment={segment} sampleRate={SR} label="take" />);
    expect(screen.queryByRole('button', { name: 'flub' })).not.toBeInTheDocument();
    expect(container.querySelectorAll('[data-slot="segment-marker"]')).toHaveLength(2);
  });
});

describe('SegmentBlock head/tail preview affordance (US5, T048)', () => {
  it('renders per-block preview buttons that fire the edge callback', async () => {
    const user = userEvent.setup();
    const onPreview = vi.fn();
    renderWithProviders(<SegmentBlock segment={segment} sampleRate={SR} label="take" onPreview={onPreview} />);

    await user.click(screen.getByRole('button', { name: 'Preview start' }));
    expect(onPreview).toHaveBeenCalledWith('head');
    await user.click(screen.getByRole('button', { name: 'Preview end' }));
    expect(onPreview).toHaveBeenCalledWith('tail');
  });

  it('omits the affordance when not wired', () => {
    renderWithProviders(<SegmentBlock segment={segment} sampleRate={SR} label="take" />);
    expect(screen.queryByRole('button', { name: 'Preview start' })).not.toBeInTheDocument();
  });
});
