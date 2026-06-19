import type { ComponentProps } from 'react';
import { cn } from '@lib/utils';

/**
 * A visibly non-functional placeholder control (Sprint 3A). It is focusable — so the eventual
 * interaction model is keyboard-validated now (SC-006) and shows a focus ring — but inert:
 * activating it does nothing (FR-005). Later editor sprints replace these with real controls.
 */
export function InertControl({ className, children, ...props }: ComponentProps<'button'>) {
  return (
    <button
      {...props}
      type="button"
      aria-disabled="true"
      data-placeholder="inert"
      onClick={(event) => event.preventDefault()}
      className={cn(
        'inline-flex cursor-default items-center justify-center gap-1.5 rounded-md text-sm outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring',
        className,
      )}
    >
      {children}
    </button>
  );
}
