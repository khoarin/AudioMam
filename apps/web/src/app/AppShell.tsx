import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { FolderTree, Library, Search, Settings } from 'lucide-react';
import { Sidebar, SidebarItem } from '@components/ui/sidebar';
import { ThemeToggle } from '@features/theme/ThemeToggle';

/**
 * Shared app shell — header (title + theme toggle) + side navigation + content region — assembled
 * only from shared components and design tokens. The Sprint 3 folder layout starts from this pattern.
 */
export function AppShell({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  return (
    <div className="bg-background text-foreground flex min-h-screen flex-col">
      <header className="border-border flex h-14 shrink-0 items-center justify-between border-b px-4">
        <span className="text-lg font-semibold">{t('app.title')}</span>
        <ThemeToggle />
      </header>
      <div className="flex flex-1">
        <Sidebar aria-label={t('nav.primary')}>
          <SidebarItem active>
            <Library /> {t('nav.library')}
          </SidebarItem>
          <SidebarItem>
            <FolderTree /> {t('nav.folders')}
          </SidebarItem>
          <SidebarItem>
            <Search /> {t('nav.search')}
          </SidebarItem>
          <SidebarItem>
            <Settings /> {t('nav.settings')}
          </SidebarItem>
        </Sidebar>
        <main className="mx-auto w-full max-w-(--container-content) flex-1 p-6">{children}</main>
      </div>
    </div>
  );
}
