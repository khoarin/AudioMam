/**
 * Pure, framework-free EDL/segment model for the audio editor (Sprint 15+, feature 023 onward).
 *
 * An edit is a non-destructive Edit Decision List: segments only *reference* a source file and a
 * portion of it; nothing here touches audio bytes (Constitution IV). All time values are integer
 * SAMPLE FRAMES. Split into cohesive modules and re-exported from this entry:
 *   - core          constants, types, errors, unit conversions, geometry, shared low-level helpers
 *   - editing       placement/selection/clipboard/split/trim/recording/punch/markers
 *   - processing    gain/pan/fade/crossfade/stretch/merge/polarity/track-levels
 *   - serialization validate / canonicalize / serialize / parse / v1→v7 upgrade chain
 *
 * Import from `@features/editor/engine/edl`.
 */
export * from './core';
export * from './editing';
export * from './processing';
export * from './serialization';
