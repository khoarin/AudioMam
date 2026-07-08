import { useRef, useState } from 'react';
import type { DragEvent, ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { cn } from '@lib/utils';
import { useUploadQueueStore } from './uploadQueueStore';

/**
 * The Browser panel's drop target (Sprint 9 US2 — the SOLE drop target this sprint, per
 * clarification): drag-over highlight, files-only handling (folder items are rejected per-item
 * with a clear message while sibling files proceed — spec edge case), and a hidden-input picker
 * fallback triggered from the toolbar for keyboard users.
 */
export function ImportDropZone({
  folderId,
  enabled,
  children,
}: {
  folderId: string;
  enabled: boolean;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const [dragOver, setDragOver] = useState(false);
  const depth = useRef(0);
  const enqueueDrop = useUploadQueueStore((state) => state.enqueueDrop);

  const acceptFiles = (files: File[], foldersRejected: number) => {
    if (foldersRejected > 0) toast.error(t('catalog.browser.import.foldersNotSupported'));
    if (files.length === 0) return;
    const result = enqueueDrop(folderId, files);
    if (result?.rejected === 'too_many') toast.error(t('catalog.browser.import.tooManyFiles'));
  };

  const handleDrop = (event: DragEvent) => {
    event.preventDefault();
    depth.current = 0;
    setDragOver(false);
    if (!enabled) return;

    const items = Array.from(event.dataTransfer.items ?? []);
    let foldersRejected = 0;
    const files: File[] = [];
    if (items.length > 0) {
      for (const item of items) {
        if (item.kind !== 'file') continue;
        const entry = (item as { webkitGetAsEntry?: () => { isDirectory: boolean } | null })
          .webkitGetAsEntry?.();
        if (entry?.isDirectory) {
          foldersRejected += 1;
          continue;
        }
        const file = item.getAsFile();
        if (file) files.push(file);
      }
    } else {
      files.push(...Array.from(event.dataTransfer.files));
    }
    acceptFiles(files, foldersRejected);
  };

  return (
    <div
      className={cn('relative flex min-h-0 flex-1 flex-col', dragOver && enabled && 'bg-accent/40')}
      onDragEnter={(event) => {
        event.preventDefault();
        depth.current += 1;
        setDragOver(true);
      }}
      onDragOver={(event) => event.preventDefault()}
      onDragLeave={() => {
        depth.current = Math.max(0, depth.current - 1);
        if (depth.current === 0) setDragOver(false);
      }}
      onDrop={handleDrop}
    >
      {children}
      {dragOver && enabled && (
        <div
          aria-hidden
          className="border-primary text-foreground pointer-events-none absolute inset-1 flex items-center justify-center rounded-md border-2 border-dashed text-sm font-medium"
        >
          {t('catalog.browser.import.dropHere')}
        </div>
      )}
    </div>
  );
}

/** Toolbar picker fallback: same enqueue path as dropping, keyboard accessible. */
export function ImportFilePicker({ folderId, disabled }: { folderId: string; disabled: boolean }) {
  const { t } = useTranslation();
  const inputRef = useRef<HTMLInputElement>(null);
  const enqueueDrop = useUploadQueueStore((state) => state.enqueueDrop);

  return (
    <>
      <input
        ref={inputRef}
        type="file"
        multiple
        className="hidden"
        data-testid="import-file-input"
        onChange={(event) => {
          const files = Array.from(event.currentTarget.files ?? []);
          event.currentTarget.value = '';
          if (files.length === 0) return;
          const result = enqueueDrop(folderId, files);
          if (result?.rejected === 'too_many') toast.error(t('catalog.browser.import.tooManyFiles'));
        }}
      />
      <button
        type="button"
        disabled={disabled}
        onClick={() => inputRef.current?.click()}
        className={cn(
          'rounded-md px-2 py-1 text-xs font-medium transition-colors',
          'text-muted-foreground hover:text-foreground focus-visible:ring-ring focus-visible:ring-1 focus-visible:outline-none',
          'disabled:pointer-events-none disabled:opacity-50',
        )}
      >
        {t('catalog.browser.import.pickFiles')}
      </button>
    </>
  );
}
