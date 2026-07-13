/**
 * Tiny module-level registry that lets the keyboard-shortcut handler (`useEditorShortcuts`) open the
 * record dialog without reaching into the component that owns its `open` state (spec 028).
 *
 * `TransportBar` owns the dialog's `open` state and registers an opener; the 'R' shortcut calls
 * `openRecordDialog`. Only one recording surface exists at a time, so a singleton is the natural
 * shape. Registered/cleared by the owner's mount/unmount effect.
 */

export interface RecordDialogController {
  open: () => void;
}

let controller: RecordDialogController | null = null;

/** Register (or clear, with `null`) the active record-dialog controller. */
export function registerRecordDialogController(next: RecordDialogController | null): void {
  controller = next;
}

/** Open the record dialog (the 'R' shortcut equivalent of clicking Record). No-op if none registered. */
export function openRecordDialog(): void {
  controller?.open();
}

/**
 * The punch surface's controller (spec 030): `Shift+R` toggles the armed punch's record/stop from
 * the shortcut handler without prop-drilling into `PunchControls`. Same singleton pattern as above.
 */
export interface PunchController {
  toggleRecord: () => void;
}

let punchController: PunchController | null = null;

/** Register (or clear, with `null`) the active punch controller. */
export function registerPunchController(next: PunchController | null): void {
  punchController = next;
}

/** Toggle the punch record/stop (the `Shift+R` shortcut). No-op if none registered. */
export function togglePunchRecord(): void {
  punchController?.toggleRecord();
}
