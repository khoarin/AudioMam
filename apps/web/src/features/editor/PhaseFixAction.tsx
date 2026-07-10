import { useTranslation } from 'react-i18next';
import { Waves } from 'lucide-react';

/**
 * Phase-inversion marker + reversible fix affordance for a segment (Sprint 16, feature 024,
 * FR-018/FR-019). Shown when a stereo source is detected out of phase, or the fix is already applied.
 * Clicking toggles the non-destructive `polarityInverted` flag (undoable via US3). Keyboard-operable
 * (FR-022); colours from the editor theme tokens (FR-024).
 */
export function PhaseFixAction({
  applied,
  onToggle,
}: Readonly<{ applied: boolean; onToggle: () => void }>) {
  const { t } = useTranslation();
  return (
    <button
      type="button"
      aria-label={applied ? t('editor.phase.fixed') : t('editor.phase.fix')}
      title={applied ? t('editor.phase.fixed') : t('editor.phase.detected')}
      data-applied={applied}
      onClick={(event) => {
        event.stopPropagation();
        onToggle();
      }}
      onPointerDown={(event) => event.stopPropagation()}
      className="focus-visible:ring-ring absolute top-0.5 right-0.5 z-1 grid size-4 place-items-center rounded focus-visible:ring-2 focus-visible:outline-none"
      style={{
        color: applied ? 'var(--color-clip-selected, var(--color-clip))' : 'var(--color-state-record, currentColor)',
      }}
    >
      <Waves className="size-3" aria-hidden />
    </button>
  );
}
