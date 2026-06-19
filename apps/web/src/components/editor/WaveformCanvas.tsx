import type { ReactNode } from 'react';
import { cn } from '@lib/utils';

/** The waveform-canvas region shell. This sprint it hosts the "no audio loaded" placeholder; a later
 *  sprint renders a real waveform into the same region in place (FR-012). */
export function WaveformCanvas({
  label,
  children,
  className,
}: {
  label: string;
  children?: ReactNode;
  className?: string;
}) {
  return (
    <section
      aria-label={label}
      data-slot="waveform-canvas"
      className={cn(
        'relative flex min-h-32 items-center justify-center overflow-hidden rounded-md bg-editor-surface-1 ring-1 ring-inset ring-border',
        className,
      )}
    >
      {children}
    </section>
  );
}
