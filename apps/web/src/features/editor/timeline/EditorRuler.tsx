import { useTranslation } from 'react-i18next';

/**
 * The live editor time ruler (Sprint 15, feature 023). Renders tick labels at the SAME pixels-per-
 * second scale the clips use, so a segment's on-screen length matches the ruler (a 10 s clip spans
 * 10 s on the ruler). Width spans the whole edit; the tick spacing adapts so labels never crowd.
 */

const STEP_SECONDS = [1, 2, 5, 10, 15, 30, 60, 120, 300, 600];
const MIN_LABEL_PX = 64;

/** Smallest "nice" tick step (seconds) whose on-screen spacing is at least `MIN_LABEL_PX`. */
function niceStep(pxPerSecond: number): number {
  for (const step of STEP_SECONDS) {
    if (step * pxPerSecond >= MIN_LABEL_PX) return step;
  }
  return STEP_SECONDS[STEP_SECONDS.length - 1];
}

function clock(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function EditorRuler({
  seconds,
  pxPerSecond,
}: Readonly<{ seconds: number; pxPerSecond: number }>) {
  const { t } = useTranslation();
  const step = niceStep(pxPerSecond);
  const ticks: number[] = [];
  for (let s = 0; s <= seconds + 1e-6; s += step) ticks.push(s);

  return (
    <div
      role="img"
      aria-label={t('editor.timeline.ruler')}
      data-slot="editor-ruler"
      className="bg-editor-surface-2 border-border text-muted-foreground relative h-6 shrink-0 border-b text-[0.625rem]"
      style={{ width: `${seconds * pxPerSecond}px` }}
    >
      {ticks.map((s) => (
        <div
          key={s}
          className="border-border absolute top-0 bottom-0 border-l pt-0.5 pl-1"
          style={{ left: `${s * pxPerSecond}px` }}
        >
          {clock(s)}
        </div>
      ))}
    </div>
  );
}
