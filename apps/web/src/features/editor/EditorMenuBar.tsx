import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Menubar,
  MenubarMenu,
  MenubarTrigger,
  MenubarContent,
  MenubarItem,
  MenubarSeparator,
} from '@components/ui/menubar';
import { ExportDialog } from './ExportDialog';

/** Desktop-app-style menu bar on the left of the editor header. Its menus open to reveal
 *  representative editor actions (File ▸ Import file…) as non-functional placeholders (FR-001a/FR-005). */
export function EditorMenuBar() {
  const { t } = useTranslation();
  const [exportOpen, setExportOpen] = useState(false);
  // Inert: selecting a placeholder action does nothing this sprint.
  const noop = (event: Event) => event.preventDefault();

  return (
    <>
    <Menubar aria-label={t('editor.menubar.label')}>
      <MenubarMenu>
        <MenubarTrigger>{t('editor.menubar.file')}</MenubarTrigger>
        <MenubarContent>
          <MenubarItem onSelect={noop}>{t('editor.menubar.import')}</MenubarItem>
          <MenubarItem onSelect={noop}>{t('editor.menubar.openRecent')}</MenubarItem>
          <MenubarSeparator />
          <MenubarItem onSelect={() => setExportOpen(true)}>{t('editor.menubar.export')}</MenubarItem>
        </MenubarContent>
      </MenubarMenu>

      <MenubarMenu>
        <MenubarTrigger>{t('editor.menubar.edit')}</MenubarTrigger>
        <MenubarContent>
          <MenubarItem onSelect={noop}>{t('editor.menubar.undo')}</MenubarItem>
          <MenubarItem onSelect={noop}>{t('editor.menubar.redo')}</MenubarItem>
        </MenubarContent>
      </MenubarMenu>

      <MenubarMenu>
        <MenubarTrigger>{t('editor.menubar.view')}</MenubarTrigger>
        <MenubarContent>
          <MenubarItem onSelect={noop}>{t('editor.menubar.zoomIn')}</MenubarItem>
          <MenubarItem onSelect={noop}>{t('editor.menubar.zoomOut')}</MenubarItem>
        </MenubarContent>
      </MenubarMenu>

      <MenubarMenu>
        <MenubarTrigger>{t('editor.menubar.help')}</MenubarTrigger>
        <MenubarContent>
          <MenubarItem onSelect={noop}>{t('editor.menubar.about')}</MenubarItem>
        </MenubarContent>
      </MenubarMenu>
    </Menubar>
    <ExportDialog open={exportOpen} onOpenChange={setExportOpen} />
    </>
  );
}
