import { describe, it, expect } from 'vitest';
import {
  InvalidEdlError,
  addSegmentAtStart,
  newEdit,
  setSegmentPolarity,
} from '@features/editor/engine/edlModel';

const seg = (id: string) => ({ id, sourceFileId: `file-${id}`, sourceInFrames: 0, sourceOutFrames: 1000 });

// Envelope v2 introduced the reversible stereo phase fix; the flag is carried forward unchanged in v3.
describe('EDL segment polarity flag', () => {
  it('setSegmentPolarity flips the reversible flag without touching geometry', () => {
    let edl = addSegmentAtStart(newEdit(), seg('a'));
    const id = edl.tracks[0].segments[0].id;
    edl = setSegmentPolarity(edl, 0, id, true);
    expect(edl.tracks[0].segments[0].polarityInverted).toBe(true);
    expect(edl.tracks[0].segments[0].positionFrames).toBe(0); // geometry unchanged
    edl = setSegmentPolarity(edl, 0, id, false);
    expect(edl.tracks[0].segments[0].polarityInverted).toBe(false);
  });

  it('throws for an unknown segment id', () => {
    expect(() => setSegmentPolarity(newEdit(), 0, 'nope', true)).toThrow(InvalidEdlError);
  });
});
