import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Search } from 'lucide-react';
import { SearchDialog } from './SearchDialog';

/**
 * The folder-panel search box (Sprint 13, feature 021), styled to the product mockup
 * (docs/mockup/edit-page.html): a rounded field with a search icon and a "find file" placeholder,
 * pinned above the folder tree. It is a button — activating it opens the modal search popup
 * ({@link SearchDialog}); it holds no query state itself (FR-001).
 */
export function SearchBoxTrigger() {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        className="border-border text-muted-foreground hover:bg-accent/50 focus-visible:ring-ring flex w-full items-center gap-1.5 rounded-lg border px-2 py-1.5 text-left text-sm focus-visible:ring-1 focus-visible:outline-none"
      >
        <Search aria-hidden className="size-3.5 shrink-0" />
        <span>{t('catalog.search.placeholder')}</span>
      </button>
      <SearchDialog open={open} onOpenChange={setOpen} />
    </>
  );
}
