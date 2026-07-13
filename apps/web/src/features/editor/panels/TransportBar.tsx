import { useEffect, useState, type KeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Circle, Pause, Play, SkipBack, SkipForward, Square } from 'lucide-react';
import { cn } from '@lib/utils';
import { useTransport } from '../hooks/useTransport';
import { TooltipButton } from './TooltipButton';
import { RecordFlow } from '../RecordFlow';
import { PunchControls } from './PunchControls';
import { registerRecordDialogController } from '../recordingController';

/**
 * The editor transport bar (Sprint 16, feature 024). Wires Play/Pause/Stop/seek + a 1×/2× speed
 * toggle to the transport engine via `useTransport`; Record stays inert until Sprint 19. Controls
 * are keyboard-operable (Space toggles play/pause) and screen-reader labelled (FR-003/FR-005/FR-022).
 * Playback is disabled with a message while a source is unresolved (FR-025).
 */
export function TransportBar() {
  const { t } = useTranslation();
  const { status, rate, blocked, play, pause, stop, seekToStart, seekToEnd, toggleRate } =
    useTransport();

  // The record dialog is the sole entry point for recording (spec 028, FR-001/FR-018); the Record
  // button and the 'R' shortcut (via the controller registry) both open it.
  const [recordOpen, setRecordOpen] = useState(false);
  useEffect(() => {
    registerRecordDialogController({ open: () => setRecordOpen(true) });
    return () => registerRecordDialogController(null);
  }, []);

  const playing = status === 'playing';
  const togglePlay = (): void => {
    if (playing) pause();
    else play();
  };
  const playPauseLabel = playing ? t('editor.transport.pause') : t('editor.transport.play');

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    if (event.key === ' ' || event.key === 'Spacebar') {
      event.preventDefault();
      togglePlay();
    }
  };

  const btn =
    'grid size-8 place-items-center rounded bg-editor-surface-3 hover:bg-editor-surface-2 ' +
    'focus-visible:ring-ring focus-visible:ring-2 focus-visible:outline-none ' +
    'disabled:opacity-40 disabled:pointer-events-none';

  return (
    <div
      role="toolbar"
      aria-label={t('editor.transport.label')}
      onKeyDown={onKeyDown}
      className="flex h-11 shrink-0 items-center gap-1 border-b border-border bg-editor-surface-1 px-3"
    >
      <TooltipButton label={t('editor.transport.seekStart')} className={btn} onClick={seekToStart}>
        <SkipBack className="size-4" aria-hidden />
      </TooltipButton>

      <TooltipButton label={playPauseLabel} shortcut="Space" className={btn} disabled={blocked} onClick={togglePlay}>
        {playing ? <Pause className="size-4" aria-hidden /> : <Play className="size-4" aria-hidden />}
      </TooltipButton>

      <TooltipButton label={t('editor.transport.stop')} className={btn} onClick={stop}>
        <Square className="size-4" aria-hidden />
      </TooltipButton>

      {/* Record opens the record dialog (spec 028) — the sole entry point for recording. */}
      <TooltipButton
        label={t('editor.transport.record')}
        shortcut="R"
        className={cn(btn, 'text-state-record')}
        onClick={() => setRecordOpen(true)}
      >
        <Circle className="size-4" aria-hidden />
      </TooltipButton>
      {recordOpen && <RecordFlow onClose={() => setRecordOpen(false)} />}

      <TooltipButton label={t('editor.transport.seekEnd')} className={btn} onClick={seekToEnd}>
        <SkipForward className="size-4" aria-hidden />
      </TooltipButton>

      <TooltipButton
        label={t('editor.transport.speed')}
        className={cn(btn, 'w-auto px-2 font-mono text-xs')}
        onClick={toggleRate}
      >
        {rate === 2 ? t('editor.transport.speed2x') : t('editor.transport.speed1x')}
      </TooltipButton>

      {/* Punch in/out surface (spec 030) — non-modal, transport-adjacent (US1/US3). */}
      <PunchControls />

      {blocked && (
        <span role="status" className="text-state-record ml-2 truncate text-xs">
          {t('editor.transport.blocked')}
        </span>
      )}
    </div>
  );
}
