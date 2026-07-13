import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithProviders } from '../test-utils';
import { UndoRedoControls } from '@features/editor/panels/UndoRedoControls';
import { useEditorStore } from '@features/editor/editorStore';
import { useTransportStore } from '@features/editor/transportStore';

const addSource = (id: string) =>
  useEditorStore.getState().addSource({ id, durationMs: 1000, sampleRateHz: 48_000, format: 'pcm_wav', name: id });

const segCount = () =>
  useEditorStore.getState().edl.tracks.reduce((n, tr) => n + tr.segments.length, 0);

beforeEach(() => act(() => {
  useEditorStore.getState().newEdit();
  useTransportStore.getState().reset();
}));
afterEach(() => act(() => useEditorStore.getState().newEdit()));

describe('UndoRedoControls (US3)', () => {
  it('undo restores the exact prior edit; redo returns forward', async () => {
    const user = userEvent.setup();
    renderWithProviders(<UndoRedoControls />);

    act(() => {
      addSource('a');
      addSource('b');
      addSource('c');
    });
    expect(segCount()).toBe(3);

    // Undo all three back to empty.
    await user.click(screen.getByRole('button', { name: /undo/i }));
    expect(segCount()).toBe(2);
    await user.click(screen.getByRole('button', { name: /undo/i }));
    await user.click(screen.getByRole('button', { name: /undo/i }));
    expect(segCount()).toBe(0);

    // Undo is now disabled at the beginning of history.
    expect(screen.getByRole('button', { name: /undo/i })).toBeDisabled();

    // Redo all three forward.
    await user.click(screen.getByRole('button', { name: /redo/i }));
    await user.click(screen.getByRole('button', { name: /redo/i }));
    await user.click(screen.getByRole('button', { name: /redo/i }));
    expect(segCount()).toBe(3);
  });

  it('does not put transport/view actions on the undo stack (FR-013)', async () => {
    const user = userEvent.setup();
    renderWithProviders(<UndoRedoControls />);

    act(() => addSource('a'));
    // Seek / zoom / select are view actions — they must not be undoable edits.
    act(() => {
      useTransportStore.getState().seek(24_000);
      useTransportStore.getState().setPxPerSecond(120);
      useTransportStore.getState().setSelection({ inFrames: 0, outFrames: 1000 });
    });

    await user.click(screen.getByRole('button', { name: /undo/i }));
    // The one undo removed the segment (the only real edit); nothing else was on the stack.
    expect(segCount()).toBe(0);
    expect(screen.getByRole('button', { name: /undo/i })).toBeDisabled();
  });
});
