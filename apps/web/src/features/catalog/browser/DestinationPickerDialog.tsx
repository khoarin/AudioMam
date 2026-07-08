import { useState } from 'react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronDown, ChevronRight, Folder as FolderIcon } from 'lucide-react';
import type { Folder } from '@lib/apiClient';
import { cn } from '@lib/utils';
import { Button } from '@components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@components/ui/dialog';
import { useFolderContents, useFolderRoots } from '../api';

interface PickerNodeProps {
  folder: Folder;
  depth: number;
  selectedId: string | null;
  disabledIds: ReadonlySet<string>;
  onSelect: (folder: Folder) => void;
}

/** One expandable folder row of the picker tree — children load lazily on expand. */
function PickerNode({ folder, depth, selectedId, disabledIds, onSelect }: PickerNodeProps) {
  const { t } = useTranslation();
  const [expanded, setExpanded] = useState(false);
  const { data } = useFolderContents(folder.id, { enabled: expanded });
  const disabled = disabledIds.has(folder.id);

  return (
    <li>
      <div className="flex items-center gap-0.5" style={{ paddingInlineStart: `${depth * 1}rem` }}>
        <button
          type="button"
          aria-label={t(expanded ? 'catalog.browser.picker.collapse' : 'catalog.browser.picker.expand', {
            name: folder.name,
          })}
          onClick={() => setExpanded((value) => !value)}
          className="text-muted-foreground hover:text-foreground rounded p-0.5"
        >
          {expanded ? <ChevronDown aria-hidden className="size-3.5" /> : <ChevronRight aria-hidden className="size-3.5" />}
        </button>
        <button
          type="button"
          disabled={disabled}
          aria-pressed={selectedId === folder.id}
          onClick={() => onSelect(folder)}
          className={cn(
            'flex min-w-0 flex-1 items-center gap-1.5 rounded px-1.5 py-1 text-left text-sm',
            'focus-visible:ring-ring focus-visible:ring-1 focus-visible:outline-none',
            selectedId === folder.id ? 'bg-accent text-accent-foreground' : 'hover:bg-accent/50',
            disabled && 'opacity-50',
          )}
        >
          <FolderIcon aria-hidden className="text-muted-foreground size-4 shrink-0" />
          <span className="truncate">{folder.name}</span>
        </button>
      </div>
      {expanded && data && data.folders.length > 0 && (
        <ul className="list-none">
          {data.folders.map((child) => (
            <PickerNode
              key={child.id}
              folder={child}
              depth={depth + 1}
              selectedId={selectedId}
              disabledIds={disabledIds}
              onSelect={onSelect}
            />
          ))}
        </ul>
      )}
    </li>
  );
}

/**
 * Destination folder picker for move / copy / link (Sprint 10, feature 017). A minimal folders-only
 * tree (lazy children via the shared contents cache) — deliberately NOT the full FolderTree, which
 * carries folder-management actions this dialog must not offer. `disabledIds` lets callers exclude
 * invalid targets (e.g. the file's current folder for a link).
 */
export function DestinationPickerDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel,
  disabledIds,
  children,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  confirmLabel: string;
  disabledIds?: readonly string[];
  children?: ReactNode;
  onConfirm: (folder: Folder) => void;
}) {
  const { t } = useTranslation();
  const { data: roots, isPending } = useFolderRoots();
  const [selected, setSelected] = useState<Folder | null>(null);
  const disabledSet = new Set(disabledIds ?? []);

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) setSelected(null);
        onOpenChange(next);
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {description && <DialogDescription>{description}</DialogDescription>}
        </DialogHeader>
        <div className="max-h-72 overflow-auto">
          {isPending ? (
            <p role="status" className="text-muted-foreground p-2 text-sm">
              {t('catalog.browser.picker.loading')}
            </p>
          ) : roots && roots.length > 0 ? (
            <ul className="list-none">
              {roots.map((root) => (
                <PickerNode
                  key={root.id}
                  folder={root}
                  depth={0}
                  selectedId={selected?.id ?? null}
                  disabledIds={disabledSet}
                  onSelect={setSelected}
                />
              ))}
            </ul>
          ) : (
            <p className="text-muted-foreground p-2 text-sm">{t('catalog.browser.picker.empty')}</p>
          )}
        </div>
        {children}
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            {t('catalog.browser.picker.cancel')}
          </Button>
          <Button
            type="button"
            disabled={!selected}
            onClick={() => selected && onConfirm(selected)}
          >
            {confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
