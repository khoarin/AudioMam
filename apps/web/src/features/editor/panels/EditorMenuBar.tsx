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
import { ExportDialog } from '../dialogs/ExportDialog';
import { SaveToCatalogDialog } from '../dialogs/SaveToCatalogDialog';
import { SaveVirtualEdlDialog } from '../dialogs/SaveVirtualEdlDialog';
import { mergeSelectionRefs } from '../io/mergeEdit';
import { useSelectionStore } from '../selectionStore';

/** Desktop-app-style menu bar on the left of the editor header. Its menus open to reveal
 *  representative editor actions (File ▸ Import file…) as non-functional placeholders (FR-001a/FR-005). */
export function EditorMenuBar() {
  const { t } = useTranslation();
  const [exportOpen, setExportOpen] = useState(false);
  const [saveToCatalogOpen, setSaveToCatalogOpen] = useState(false);
  const [virtualEdlOpen, setVirtualEdlOpen] = useState(false);
  const selected = useSelectionStore((s) => s.selected);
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
          {/* Sprint 22 US3: save the edit / selection / segment INTO the catalog (mirror of Export). */}
          <MenubarItem onSelect={() => setSaveToCatalogOpen(true)}>{t('editor.saveToCatalog.menu')}</MenubarItem>
          {/* Sprint 22 US4: save the edit as a first-class VIRTUAL EDL catalog file. */}
          <MenubarItem onSelect={() => setVirtualEdlOpen(true)}>{t('editor.virtualEdl.menu')}</MenubarItem>
        </MenubarContent>
      </MenubarMenu>

      <MenubarMenu>
        <MenubarTrigger>{t('editor.menubar.edit')}</MenubarTrigger>
        <MenubarContent>
          <MenubarItem onSelect={noop}>{t('editor.menubar.undo')}</MenubarItem>
          <MenubarItem onSelect={noop}>{t('editor.menubar.redo')}</MenubarItem>
          <MenubarSeparator />
          {/* Merge (Sprint 22 US2): same flow as the SegmentActions button; needs ≥ 2 members. */}
          <MenubarItem
            disabled={selected.length < 2}
            onSelect={() => void mergeSelectionRefs(selected)}
          >
            {t('editor.merge.action')}
          </MenubarItem>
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
    <SaveToCatalogDialog open={saveToCatalogOpen} onOpenChange={setSaveToCatalogOpen} />
    <SaveVirtualEdlDialog open={virtualEdlOpen} onOpenChange={setVirtualEdlOpen} />
    </>
  );
}
