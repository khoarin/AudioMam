import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act } from '@testing-library/react';
import { renderWithProviders } from '../test-utils';
import { EditTimeline } from '@features/editor/timeline/EditTimeline';
import { useEditorStore } from '@features/editor/editorStore';
import { useTransportStore } from '@features/editor/transportStore';

/**
 * Spec 028 T024 (US4) — track headers have a FIXED height: every header column is pinned to its lane
 * row height (never grows to fit its controls) and stays aligned with its lane, across any number of
 * tracks and control combinations (FR-014/015/016). jsdom has no layout engine, so we assert the
 * pinned inline height on the header column matches its lane area (the geometry contract), rather
 * than measuring rendered pixels.
 */

const addTrackWithAudio = (id: string) =>
  act(() => {
    useEditorStore.getState().addTrack();
    useEditorStore.getState().addSource({ id, durationMs: 1_000, sampleRateHz: 48_000, format: 'pcm_wav', name: id });
  });

beforeEach(() =>
  act(() => {
    useEditorStore.getState().newEdit();
    useTransportStore.getState().reset();
  }),
);
afterEach(() => act(() => useEditorStore.getState().newEdit()));

const heights = (container: HTMLElement, slot: string) =>
  Array.from(container.querySelectorAll<HTMLElement>(`[data-slot="${slot}"]`)).map((el) => el.style.height);

describe('fixed-height track headers (US4)', () => {
  it('pins each header column to its lane height and keeps them equal across many tracks', () => {
    // 8 tracks — the Sprint-17 multitrack load target — with varying content.
    const { container } = renderWithProviders(<EditTimeline />);
    for (let i = 0; i < 7; i += 1) addTrackWithAudio(`src-${i}`);

    const headerHeights = heights(container, 'track-header-column');
    const laneHeights = heights(container, 'track-lane-area');

    expect(headerHeights).toHaveLength(8);
    // Every header column height equals its lane's height (aligned; no header taller than its row).
    expect(headerHeights).toEqual(laneHeights);
    // All headers share the same fixed height when no track is expanded (uniform, not content-driven).
    expect(new Set(headerHeights).size).toBe(1);
    // Spec 030 sizing: the DEFAULT lane is tall (120px) and wide (w-52 / 208px) enough that the full
    // header stack (name + chips + levels + arm + delete) fits WITHOUT the column scrolling.
    expect(headerHeights[0]).toBe('120px');
    const headerColumn = container.querySelector<HTMLElement>('[data-slot="track-header-column"]');
    expect(headerColumn?.className).toContain('w-52');
  });

  it('keeps header and lane aligned when a track is expanded (still fixed, not auto)', () => {
    const { container } = renderWithProviders(<EditTimeline />);
    addTrackWithAudio('a');
    act(() => useTransportStore.getState().toggleExpandedTrack(0)); // expand track 0 → 176px, others 64px

    // Even with differing per-row heights, each header column matches its own lane area exactly.
    expect(heights(container, 'track-header-column')).toEqual(heights(container, 'track-lane-area'));
  });
});
