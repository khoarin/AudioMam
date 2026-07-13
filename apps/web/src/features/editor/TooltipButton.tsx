import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { Tooltip, TooltipContent, TooltipTrigger } from '@components/ui/tooltip';

export interface TooltipButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  /** Accessible name + tooltip text (required — every button gets a hover tooltip). */
  label: string;
  /** Optional keyboard-shortcut hint shown as a `kbd` chip in the tooltip (e.g. `${MOD_KEY}+C`). */
  shortcut?: string;
  children: ReactNode;
}

/**
 * A button that always shows a hover/focus tooltip with its action label, and — when the action has a
 * keyboard shortcut — the shortcut rendered as a `kbd` chip beside it (Sprint 18). Wraps the shared
 * shadcn Tooltip (the app-level `TooltipProvider` is already mounted). The tooltip also serves as the
 * accessible name, so icon-only buttons stay labeled for screen readers.
 */
export function TooltipButton({ label, shortcut, children, ...props }: Readonly<TooltipButtonProps>) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button type="button" aria-label={label} aria-keyshortcuts={shortcut} {...props}>
          {children}
        </button>
      </TooltipTrigger>
      <TooltipContent>
        {label}
        {shortcut && (
          <kbd
            data-slot="kbd"
            className="bg-background/15 text-background ml-0.5 rounded-sm px-1 py-0.5 font-mono text-[10px] leading-none"
          >
            {shortcut}
          </kbd>
        )}
      </TooltipContent>
    </Tooltip>
  );
}
