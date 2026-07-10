import { describe, it, expect } from 'vitest';
import {
  canRedo,
  canUndo,
  initHistory,
  pushHistory,
  redo,
  resetHistory,
  undo,
} from '@features/editor/engine/history';

describe('history', () => {
  it('starts empty around the initial present', () => {
    const h = initHistory('a');
    expect(h.present).toBe('a');
    expect(canUndo(h)).toBe(false);
    expect(canRedo(h)).toBe(false);
  });

  it('undo restores the exact prior state; redo returns forward', () => {
    let h = initHistory('a');
    h = pushHistory(h, 'b');
    expect(h.present).toBe('b');
    h = undo(h);
    expect(h.present).toBe('a');
    expect(canRedo(h)).toBe(true);
    h = redo(h);
    expect(h.present).toBe('b');
  });

  it('undoes 5 sequential operations back to the exact original (unlimited depth)', () => {
    let h = initHistory(0);
    for (let i = 1; i <= 5; i++) h = pushHistory(h, i);
    expect(h.present).toBe(5);
    for (let i = 4; i >= 0; i--) h = undo(h);
    expect(h.present).toBe(0);
    // redo all the way forward again
    for (let i = 1; i <= 5; i++) h = redo(h);
    expect(h.present).toBe(5);
  });

  it('clears the redo future when a new state is pushed', () => {
    let h = pushHistory(initHistory('a'), 'b');
    h = undo(h); // present 'a', future ['b']
    h = pushHistory(h, 'c'); // diverge
    expect(h.present).toBe('c');
    expect(canRedo(h)).toBe(false);
  });

  it('is a no-op to undo/redo past the ends', () => {
    const h = initHistory('a');
    expect(undo(h)).toBe(h);
    expect(redo(h)).toBe(h);
  });

  it('resetHistory starts fresh (New edit / load)', () => {
    let h = pushHistory(initHistory('a'), 'b');
    h = resetHistory('x');
    expect(h.present).toBe('x');
    expect(canUndo(h)).toBe(false);
  });
});
