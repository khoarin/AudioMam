import * as React from 'react';
import { cn } from '@lib/utils';

/**
 * A minimal list pattern (rows + selected state + empty state). Custom rather than shadcn — there is
 * no generic "list" primitive; this is a thin token-driven composition (front-end §I, recorded).
 */
function List({ className, ...props }: React.ComponentProps<'ul'>) {
  return (
    <ul
      data-slot="list"
      className={cn('divide-border bg-card text-card-foreground divide-y rounded-lg ring-1 ring-foreground/10', className)}
      {...props}
    />
  );
}

function ListItem({
  className,
  active,
  ...props
}: React.ComponentProps<'li'> & { active?: boolean }) {
  return (
    <li
      data-slot="list-item"
      data-active={active || undefined}
      className={cn('flex items-center gap-2 px-3 py-2 text-sm data-[active]:bg-muted', className)}
      {...props}
    />
  );
}

function ListEmpty({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="list-empty"
      className={cn('text-muted-foreground px-3 py-8 text-center text-sm', className)}
      {...props}
    />
  );
}

export { List, ListItem, ListEmpty };
