import type { ReactNode } from 'react';
import { cn } from '@lib/utils';

/**
 * One track lane — the horizontal surface that holds clip blocks. A later sprint fills it with real
 * clips/waveform segments (FR-012); here it carries the `track` surface tone so the dense multitrack
 * view stays scannable (§XV.a near-flat tonal layering).
 */
export function TrackLane({ children, className }: { children?: ReactNode; className?: string }) {
  return (
    <div
      data-slot="track-lane"
      className={cn(
        'relative h-14 min-w-[48rem] rounded-md bg-track/40 ring-1 ring-inset ring-border',
        className,
      )}
    >
      {children}
    </div>
  );
}
