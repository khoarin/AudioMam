import { WaveformView } from './WaveformView';
import type { Peaks } from '../engine/waveform';

/**
 * Live scrolling waveform of the take-so-far for the recording dialog (spec 028 rework). A thin
 * recording-framed wrapper around the shared, DPR-crisp `WaveformView` (the same pure `drawWaveform`
 * used for clips), fed the rolling scrolling-peaks window from the session's capture tap. Silence
 * draws flat. Shown alongside the stereo VU meter.
 */
export function LiveCaptureWaveform({ peaks, label }: Readonly<{ peaks: Peaks; label: string }>) {
  return (
    <div
      data-slot="live-capture-waveform"
      className="bg-editor-surface-3 ring-border h-32 w-full overflow-hidden rounded-md ring-1 ring-inset"
    >
      <WaveformView peaks={peaks} label={label} />
    </div>
  );
}
