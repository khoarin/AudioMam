import { useTranslation } from 'react-i18next';
import { Circle, Pause, Play, Save, Square, Trash2 } from 'lucide-react';
import { cn } from '@lib/utils';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@components/ui/dialog';
import { TooltipButton } from '../panels/TooltipButton';
import { DeviceSelect } from '../panels/DeviceSelect';
import { StereoVuMeter } from '../meters/StereoVuMeter';
import { LiveCaptureWaveform } from '../timeline/LiveCaptureWaveform';
import { formatElapsed } from '../hooks/useElapsedSeconds';
import type { StereoLevel } from '../engine/recordingSession';
import type { Peaks } from '../engine/waveform';
import type { RecordingError } from '../recordConfig';

/**
 * Step 2 of the recorder (spec 028 rework): the recording dialog. It opens **idle** — nothing is
 * captured until the user presses **Record** in the footer. A stereo (L/R) VU meter shows the live
 * input the whole time. The footer is a professional transport: Record / Pause / Resume, Play back
 * the take, Save, Discard, and an input-device selector (switchable while idle).
 */

export type CaptureStatus = 'idle' | 'recording' | 'paused';

const ERROR_KEY: Record<RecordingError, string> = {
  denied: 'editor.recording.errorDenied',
  'no-device': 'editor.recording.errorNoDevice',
  'insecure-context': 'editor.recording.errorInsecure',
  unavailable: 'editor.recording.errorUnavailable',
  'save-failed': 'editor.recording.errorSaveFailed',
};

export function RecordingDialog({
  open,
  fileName,
  level,
  peaks,
  elapsedSeconds,
  status,
  hasCapture,
  isPlaying,
  deviceId,
  onDeviceChange,
  error,
  onRecord,
  onPause,
  onResume,
  onPlay,
  onStopPlay,
  onSave,
  onDiscard,
}: Readonly<{
  open: boolean;
  fileName: string;
  level: StereoLevel;
  peaks: Peaks;
  elapsedSeconds: number;
  status: CaptureStatus;
  hasCapture: boolean;
  isPlaying: boolean;
  deviceId: string | null;
  onDeviceChange: (deviceId: string | null) => void;
  error: RecordingError | null;
  onRecord: () => void;
  onPause: () => void;
  onResume: () => void;
  onPlay: () => void;
  onStopPlay: () => void;
  onSave: () => void;
  onDiscard: () => void;
}>) {
  const { t } = useTranslation();
  const recording = status === 'recording';
  const paused = status === 'paused';
  const idle = status === 'idle';

  const footBtn =
    'grid size-10 place-items-center rounded-md bg-editor-surface-3 hover:bg-editor-surface-2 ' +
    'focus-visible:ring-ring focus-visible:ring-2 focus-visible:outline-none disabled:opacity-40 disabled:pointer-events-none';

  // Dismissing the recording dialog discards the take (a capture is never silently persisted).
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onDiscard()}>
      <DialogContent className="max-h-[90vh] w-[95vw] max-w-4xl overflow-y-auto sm:w-full sm:max-w-4xl">
        <DialogHeader>
          <DialogTitle>{t('editor.recording.recordingTitle', { name: fileName })}</DialogTitle>
        </DialogHeader>

        <div className="flex flex-col gap-4">
          <div className="flex items-center justify-center gap-2" role="status" aria-label={t('editor.recording.elapsed')}>
            {recording && <span aria-hidden className="bg-state-record size-2 animate-pulse rounded-full" />}
            <span className="text-editor-text-1 font-mono text-2xl tabular-nums">{formatElapsed(elapsedSeconds)}</span>
          </div>

          {/* Full-width waveform, with the compact stereo VU meter below it. */}
          <LiveCaptureWaveform peaks={peaks} label={t('editor.recording.waveform')} />
          <StereoVuMeter level={level} />

          {error && (
            <span role="alert" className="text-state-record text-xs">
              {t(ERROR_KEY[error])}
            </span>
          )}

          {/* Footer transport. */}
          <div className="border-border flex w-full items-center justify-between gap-2 border-t pt-3">
            <div className="flex items-center gap-1.5">
              {/* Primary: Record (idle) → Pause (recording) → Resume (paused). */}
              {recording ? (
                <TooltipButton label={t('editor.recording.pause')} className={footBtn} onClick={onPause}>
                  <Pause className="size-5" aria-hidden />
                </TooltipButton>
              ) : (
                <TooltipButton
                  label={paused ? t('editor.recording.resume') : t('editor.recording.record')}
                  className={cn(footBtn, 'text-state-record')}
                  onClick={paused ? onResume : onRecord}
                >
                  <Circle className="size-5" aria-hidden />
                </TooltipButton>
              )}

              {/* Play back the take (or stop playback). */}
              {isPlaying ? (
                <TooltipButton label={t('editor.recording.stopPlay')} className={footBtn} onClick={onStopPlay}>
                  <Square className="size-5" aria-hidden />
                </TooltipButton>
              ) : (
                <TooltipButton
                  label={t('editor.recording.play')}
                  className={footBtn}
                  disabled={!hasCapture || recording}
                  onClick={onPlay}
                >
                  <Play className="size-5" aria-hidden />
                </TooltipButton>
              )}

              <TooltipButton
                label={t('editor.recording.save')}
                className={cn(footBtn, 'text-state-play')}
                disabled={!hasCapture}
                onClick={onSave}
              >
                <Save className="size-5" aria-hidden />
              </TooltipButton>

              <TooltipButton label={t('editor.recording.discard')} className={footBtn} onClick={onDiscard}>
                <Trash2 className="size-5" aria-hidden />
              </TooltipButton>
            </div>

            <DeviceSelect deviceId={deviceId} onChange={onDeviceChange} disabled={!idle} />
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
