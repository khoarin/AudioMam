import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ApiError, type SearchResult } from '@lib/apiClient';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@components/ui/dialog';
import { useSelectedFolderStore } from '../browser/selectedFolderStore';
import { useSearchFiles } from '../api';
import { SearchInput } from './SearchInput';
import { SearchResultList } from './SearchResultList';

const DEBOUNCE_MS = 300;

/**
 * The search popup (Sprint 13, feature 021): a centered modal dialog (shared shadcn `Dialog`, so
 * focus trap + Escape + click-away come for free) hosting the as-you-type input and ranked results.
 * The input value is debounced (~300 ms) before the query runs (FR-001); activating a result closes
 * the popup and navigates to the file's folder (FR-006). A search fault is contained here (FR-014).
 */
export function SearchDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t } = useTranslation();
  const [value, setValue] = useState('');
  const [debounced, setDebounced] = useState('');
  const selectFolder = useSelectedFolderStore((state) => state.select);

  // Debounce the input before it drives the query key (bounds as-you-type request volume).
  useEffect(() => {
    const handle = window.setTimeout(() => setDebounced(value), DEBOUNCE_MS);
    return () => window.clearTimeout(handle);
  }, [value]);

  // Start each opening fresh.
  useEffect(() => {
    if (!open) {
      setValue('');
      setDebounced('');
    }
  }, [open]);

  const query = useSearchFiles(debounced);
  const trimmed = debounced.trim();

  const activate = (result: SearchResult) => {
    // The browser panel keys off the folder id; parentId/ownerId are not consulted for navigation.
    selectFolder({
      id: result.folderId,
      name: result.folderPath,
      parentId: null,
      ownerId: '',
      isPersonal: false,
    });
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="top-24 max-w-lg translate-y-0 gap-0 overflow-hidden p-0">
        <DialogHeader className="border-b p-2">
          <DialogTitle className="sr-only">{t('catalog.search.title')}</DialogTitle>
          <DialogDescription className="sr-only">{t('catalog.search.description')}</DialogDescription>
          <SearchInput value={value} onChange={setValue} />
        </DialogHeader>
        <SearchResultList
          query={trimmed}
          isPending={query.isPending}
          isError={query.isError}
          errorCode={query.error instanceof ApiError ? query.error.problem.code : undefined}
          results={query.data?.results ?? []}
          hasMore={query.data?.hasMore ?? false}
          onActivate={activate}
        />
      </DialogContent>
    </Dialog>
  );
}
