import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Blend, Replace, X } from 'lucide-react';
import { DEFAULT_CROSSFADE_CURVE, moveWithCrossfade } from './engine/edlModel';
import { useEditorStore } from './editorStore';

/**
 * Inline overlap chooser (Sprint 22 US5, FR-004 — clarification Q5: no persistent mode, no
 * modifier key): shown when a single-segment gesture's INTENT overlapped existing audio. The
 * timeline sits at today's legal snap; the chooser converts the parked intent — **Crossfade**
 * (US1's join; only a simple single-neighbour overlap), **Overwrite** (clear the covered region),
 * or **Keep** (stay at the snap). Keyboard-operable (buttons + Escape = Keep); one undoable step.
 */
export function OverlapChooser() {
  const { t } = useTranslation();
  const pending = useEditorStore((s) => s.pendingOverlap);
  const edl = useEditorStore((s) => s.edl);

  useEffect(() => {
    if (!pending) return;
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        useEditorStore.getState().resolveOverlap('cancel');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [pending]);

  if (!pending) return null;

  // Crossfade only converts a SIMPLE pair (one unlocked neighbour, head/tail overlap) — probe the
  // pure conversion: an unchanged edl means the intent does not qualify (interior / multi / locked).
  const crossfadePossible =
    moveWithCrossfade(edl, pending.trackIndex, pending.segmentId, pending.targetPositionFrames, DEFAULT_CROSSFADE_CURVE) !== edl;

  const btn =
    'inline-flex items-center gap-1 rounded-md border border-border px-2 py-1 text-xs hover:bg-accent focus-visible:ring-ring focus-visible:ring-2 focus-visible:outline-none disabled:opacity-40';

  return (
    <div
      role="dialog"
      aria-label={t('editor.overlap.title')}
      className="border-border bg-popover absolute top-2 left-1/2 z-20 flex -translate-x-1/2 items-center gap-2 rounded-md border p-2 shadow-md"
    >
      <span className="text-muted-foreground text-xs">{t('editor.overlap.title')}</span>
      <button
        type="button"
        className={btn}
        disabled={!crossfadePossible}
        title={crossfadePossible ? undefined : t('editor.overlap.crossfadeUnavailable')}
        onClick={() => useEditorStore.getState().resolveOverlap('crossfade')}
      >
        <Blend aria-hidden className="size-3.5" /> {t('editor.overlap.crossfade')}
      </button>
      <button
        type="button"
        className={btn}
        onClick={() => useEditorStore.getState().resolveOverlap('overwrite')}
      >
        <Replace aria-hidden className="size-3.5" /> {t('editor.overlap.overwrite')}
      </button>
      <button
        type="button"
        className={btn}
        onClick={() => useEditorStore.getState().resolveOverlap('cancel')}
      >
        <X aria-hidden className="size-3.5" /> {t('editor.overlap.keep')}
      </button>
    </div>
  );
}
