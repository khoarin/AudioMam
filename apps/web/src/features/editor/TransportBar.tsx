import type { KeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Circle, Pause, Play, SkipBack, SkipForward, Square } from 'lucide-react';
import { cn } from '@lib/utils';
import { InertControl } from '@components/editor/InertControl';
import { useTransport } from './useTransport';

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

  const playing = status === 'playing';
  const togglePlay = (): void => {
    if (playing) pause();
    else play();
  };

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
      <button type="button" aria-label={t('editor.transport.seekStart')} className={btn} onClick={seekToStart}>
        <SkipBack className="size-4" aria-hidden />
      </button>

      <button
        type="button"
        aria-label={playing ? t('editor.transport.pause') : t('editor.transport.play')}
        className={btn}
        disabled={blocked}
        title={blocked ? t('editor.transport.blocked') : undefined}
        onClick={togglePlay}
      >
        {playing ? <Pause className="size-4" aria-hidden /> : <Play className="size-4" aria-hidden />}
      </button>

      <button type="button" aria-label={t('editor.transport.stop')} className={btn} onClick={stop}>
        <Square className="size-4" aria-hidden />
      </button>

      {/* Record is inert until Sprint 19. */}
      <InertControl aria-label={t('editor.transport.record')} className="size-8 bg-editor-surface-3 text-state-record">
        <Circle className="size-4" />
      </InertControl>

      <button type="button" aria-label={t('editor.transport.seekEnd')} className={btn} onClick={seekToEnd}>
        <SkipForward className="size-4" aria-hidden />
      </button>

      <button
        type="button"
        aria-label={t('editor.transport.speed')}
        className={cn(btn, 'w-auto px-2 font-mono text-xs')}
        onClick={toggleRate}
      >
        {rate === 2 ? t('editor.transport.speed2x') : t('editor.transport.speed1x')}
      </button>

      {blocked && (
        <span role="status" className="text-state-record ml-2 truncate text-xs">
          {t('editor.transport.blocked')}
        </span>
      )}
    </div>
  );
}
