import { useEditorStore } from './editorStore';
import { useTransportStore } from './transportStore';
import { togglePunchRecord } from './recordingController';

/**
 * Sentence re-record (Sprint 20, feature 030 — US2, FR-008): a ONE-GESTURE punch whose region
 * derives from the current selection. Auto-arms the target track (disarming any other, the
 * exactly-one rule), sets the punch region, arms the punch (the locked-overlap gate re-runs), and
 * starts the ride through the mounted punch surface — no manual arming step, no prompt.
 */
export function startPunchRerecord(trackIndex: number, inFrames: number, outFrames: number): boolean {
  const transport = useTransportStore.getState();
  transport.armTrack(trackIndex);
  transport.setPunchRegion(inFrames, outFrames);
  if (!transport.armPunch(useEditorStore.getState().edl)) return false; // locked/degenerate — refused
  togglePunchRecord(); // the armed punch starts recording via the registered punch surface
  return true;
}
