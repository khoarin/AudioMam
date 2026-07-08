import { useTranslation } from 'react-i18next';
import { FileText, Headphones, PanelsTopLeft, Radio, SquareArrowOutUpRight } from 'lucide-react';
import type { FileEntry } from '@lib/apiClient';
import {
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuItem,
} from '@components/ui/dropdown-menu';
import { usePreviewStore } from './previewStore';
import { useFileSelectionStore } from './selectionStore';

/**
 * Sprint 12 US3 — the "Open ▸" mode chooser (feature 019). A front-end routing intent only
 * (research §6): metadata focuses the Info-panel AM form on the file, preview opens the existing
 * player, and production / on-air open labelled placeholders. Opening is status-neutral and
 * non-exclusive (FR-009) — it calls no backend. Rendered inside the file actions menu.
 */
export function OpenModeMenu({
  file,
  onProduction,
  onOnAir,
}: {
  file: FileEntry;
  onProduction: () => void;
  onOnAir: () => void;
}) {
  const { t } = useTranslation();
  const play = usePreviewStore((state) => state.play);
  const focusInfo = () => useFileSelectionStore.getState().selectOnly(file.id);

  return (
    <DropdownMenuSub>
      <DropdownMenuSubTrigger>
        <SquareArrowOutUpRight aria-hidden /> {t('catalog.browser.openMode.trigger')}
      </DropdownMenuSubTrigger>
      <DropdownMenuSubContent>
        <DropdownMenuItem onSelect={focusInfo}>
          <FileText aria-hidden /> {t('catalog.browser.openMode.metadata')}
        </DropdownMenuItem>
        <DropdownMenuItem disabled={!file.media} onSelect={() => file.media && play(file)}>
          <Headphones aria-hidden /> {t('catalog.browser.openMode.preview')}
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={onProduction}>
          <PanelsTopLeft aria-hidden /> {t('catalog.browser.openMode.production.label')}
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={onOnAir}>
          <Radio aria-hidden /> {t('catalog.browser.openMode.onair.label')}
        </DropdownMenuItem>
      </DropdownMenuSubContent>
    </DropdownMenuSub>
  );
}
