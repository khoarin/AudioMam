import { afterEach, describe, expect, it, vi } from 'vitest';
import { registerRecordDialogController, openRecordDialog } from '@features/editor/recordingController';

/**
 * Spec 028 T015 — the record-dialog controller registry: the 'R' shortcut opens the dialog via the
 * registered opener, and is a safe no-op when nothing is registered.
 */

afterEach(() => registerRecordDialogController(null));

describe('openRecordDialog', () => {
  it('calls the registered opener', () => {
    const open = vi.fn();
    registerRecordDialogController({ open });
    openRecordDialog();
    expect(open).toHaveBeenCalledTimes(1);
  });

  it('is a no-op with no controller registered', () => {
    registerRecordDialogController(null);
    expect(() => openRecordDialog()).not.toThrow();
  });
});
