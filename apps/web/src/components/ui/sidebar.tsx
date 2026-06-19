import * as React from 'react';
import { cn } from '@lib/utils';

/**
 * A lean side-navigation for the app shell. Custom rather than the full shadcn `sidebar` (which pulls
 * sheet/skeleton/mobile-hook sub-deps the foundation does not yet need); this token-driven nav meets
 * the same a11y bar and is recorded per front-end §I ("build custom when bundle-size/fit rules out").
 */
function Sidebar({ className, ...props }: React.ComponentProps<'nav'>) {
  return (
    <nav
      data-slot="sidebar"
      className={cn(
        'bg-sidebar text-sidebar-foreground border-sidebar-border flex w-(--container-sidebar) flex-col gap-1 border-r p-2',
        className,
      )}
      {...props}
    />
  );
}

function SidebarItem({
  className,
  active,
  ...props
}: React.ComponentProps<'button'> & { active?: boolean }) {
  return (
    <button
      type="button"
      data-slot="sidebar-item"
      data-active={active || undefined}
      aria-current={active ? 'page' : undefined}
      className={cn(
        'flex items-center gap-2 rounded-md px-3 py-2 text-left text-sm font-medium',
        'hover:bg-sidebar-accent hover:text-sidebar-accent-foreground',
        'focus-visible:ring-ring focus-visible:ring-2 focus-visible:outline-none',
        'data-[active]:bg-sidebar-accent data-[active]:text-sidebar-accent-foreground',
        "[&_svg]:size-4 [&_svg]:shrink-0",
        className,
      )}
      {...props}
    />
  );
}

export { Sidebar, SidebarItem };
