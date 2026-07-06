import { useTranslation } from 'react-i18next';
import { Folder, FolderOpen, Link2, Scissors, Search } from 'lucide-react';
import { cn } from '@lib/utils';
import { InertControl } from '@components/editor/InertControl';
import { mockFolders, mockClips } from './mockSideNav';

/**
 * The left navigation rail — a static, purely-visual mock of the mockup's side nav (search box +
 * Folders list + Clipbin list). It represents the Folder tree, Search, and Clipbin panels in their
 * populated form so the layout looks final from day one. Everything is **inert** this sprint
 * (`InertControl`: focusable for keyboard a11y, no-op on activation); the real folder tree / search /
 * clipbin fill these regions in later sprints.
 */
export function SideNav() {
  const { t } = useTranslation();

  return (
    <div
      data-slot="side-nav"
      className="bg-card text-card-foreground flex h-full min-h-0 flex-col gap-3 overflow-auto p-2"
    >
      <InertControl
        aria-label={t('shell.sideNav.search')}
        className="border-border bg-background text-muted-foreground hover:bg-accent h-8 w-full justify-start gap-2 border px-2"
      >
        <Search className="size-3.5 shrink-0" />
        <span className="truncate text-xs">{t('shell.sideNav.search')}</span>
      </InertControl>

      <nav aria-label={t('shell.panel.folderTree')}>
        <p className="text-muted-foreground px-1 pb-1 text-xs font-medium">
          {t('shell.panel.folderTree')}
        </p>
        <ul className="flex flex-col gap-0.5">
          {mockFolders.map((folder) => {
            const Icon = folder.kind === 'link' ? Link2 : folder.selected ? FolderOpen : Folder;
            return (
              <li key={folder.id}>
                <InertControl
                  aria-current={folder.selected ? 'true' : undefined}
                  className={cn(
                    'h-7 w-full justify-start gap-2 px-2 text-sm',
                    folder.selected
                      ? 'bg-accent text-accent-foreground'
                      : 'text-foreground hover:bg-accent',
                  )}
                >
                  <Icon className="size-4 shrink-0" />
                  <span className="truncate">{folder.name}</span>
                </InertControl>
              </li>
            );
          })}
        </ul>
      </nav>

      <nav aria-label={t('shell.panel.clipbin')}>
        <p className="text-muted-foreground px-1 pb-1 text-xs font-medium">
          {t('shell.panel.clipbin')}
        </p>
        <ul className="flex flex-col gap-0.5">
          {mockClips.map((clip) => (
            <li key={clip.id}>
              <InertControl className="text-foreground hover:bg-accent h-7 w-full justify-start gap-2 px-2 text-sm">
                <Scissors className="size-4 shrink-0" />
                <span className="truncate">{clip.name}</span>
              </InertControl>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}
