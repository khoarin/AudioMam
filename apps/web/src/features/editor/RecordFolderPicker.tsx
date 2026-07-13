import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronDown, ChevronRight, Folder as FolderIcon } from 'lucide-react';
import type { Folder } from '@lib/apiClient';
import { cn } from '@lib/utils';
import { useFolderContents, useFolderRoots } from '@features/catalog/api';

/**
 * A compact, self-contained folder tree for the record setup dialog (spec 028 rework) — pick the
 * destination folder directly in the popup instead of relying on the browser panel's selection.
 * Folders-only, lazy children via the shared contents cache; selection is reported up.
 */

function Node({
  folder,
  depth,
  selectedId,
  onSelect,
}: Readonly<{ folder: Folder; depth: number; selectedId: string | null; onSelect: (folder: Folder) => void }>) {
  const { t } = useTranslation();
  const [expanded, setExpanded] = useState(false);
  const { data } = useFolderContents(folder.id, { enabled: expanded });

  return (
    <li>
      <div className="flex items-center gap-0.5" style={{ paddingInlineStart: `${depth}rem` }}>
        <button
          type="button"
          aria-label={t(expanded ? 'catalog.browser.picker.collapse' : 'catalog.browser.picker.expand', { name: folder.name })}
          onClick={() => setExpanded((v) => !v)}
          className="text-muted-foreground hover:text-foreground rounded p-0.5"
        >
          {expanded ? <ChevronDown aria-hidden className="size-3.5" /> : <ChevronRight aria-hidden className="size-3.5" />}
        </button>
        <button
          type="button"
          aria-pressed={selectedId === folder.id}
          onClick={() => onSelect(folder)}
          className={cn(
            'flex min-w-0 flex-1 items-center gap-1.5 rounded px-1.5 py-1 text-left text-sm',
            'focus-visible:ring-ring focus-visible:ring-1 focus-visible:outline-none',
            selectedId === folder.id ? 'bg-accent text-accent-foreground' : 'hover:bg-accent/50',
          )}
        >
          <FolderIcon aria-hidden className="text-muted-foreground size-4 shrink-0" />
          <span className="truncate">{folder.name}</span>
        </button>
      </div>
      {expanded && data && data.folders.length > 0 && (
        <ul className="list-none">
          {data.folders.map((child) => (
            <Node key={child.id} folder={child} depth={depth + 1} selectedId={selectedId} onSelect={onSelect} />
          ))}
        </ul>
      )}
    </li>
  );
}

export function RecordFolderPicker({
  selectedId,
  onSelect,
}: Readonly<{ selectedId: string | null; onSelect: (folder: Folder) => void }>) {
  const { t } = useTranslation();
  const { data: roots, isPending } = useFolderRoots();

  return (
    <div
      role="tree"
      aria-label={t('editor.recording.chooseFolder')}
      className="border-border max-h-40 overflow-auto rounded-md border p-1"
    >
      {isPending ? (
        <p role="status" className="text-muted-foreground p-1 text-xs">
          {t('catalog.browser.picker.loading')}
        </p>
      ) : roots && roots.length > 0 ? (
        <ul className="list-none">
          {roots.map((root) => (
            <Node key={root.id} folder={root} depth={0} selectedId={selectedId} onSelect={onSelect} />
          ))}
        </ul>
      ) : (
        <p className="text-muted-foreground p-1 text-xs">{t('catalog.browser.picker.empty')}</p>
      )}
    </div>
  );
}
