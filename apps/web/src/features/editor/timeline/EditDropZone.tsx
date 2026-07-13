import { type ReactNode, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { cn } from '@lib/utils';
import { type BringInFile } from '../io/bringIn';
import { FILE_DND_MIME, readFileDragData } from './dnd';

/**
 * Drop target that accepts a dragged catalog file and hands it to the editor to append as a segment
 * (Sprint 15, feature 023, FR-008). Only reacts to the editor's file MIME so unrelated drags pass
 * through. Shows a clear drop affordance while a valid file hovers.
 */
export function EditDropZone({
  children,
  onFile,
  className,
}: {
  children: ReactNode;
  onFile: (file: BringInFile) => void;
  className?: string;
}) {
  const { t } = useTranslation();
  const [isOver, setIsOver] = useState(false);

  return (
    <div
      data-slot="edit-dropzone"
      onDragOver={(event) => {
        if (!event.dataTransfer.types.includes(FILE_DND_MIME)) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = 'copy';
        setIsOver(true);
      }}
      onDragLeave={() => setIsOver(false)}
      onDrop={(event) => {
        const file = readFileDragData(event.dataTransfer);
        if (!file) return;
        event.preventDefault();
        setIsOver(false);
        onFile(file);
      }}
      className={cn('relative flex min-h-0 flex-1', isOver && 'ring-ring rounded-md ring-2', className)}
    >
      {children}
      {isOver && (
        <div
          aria-hidden
          className="bg-editor-surface-1/70 text-foreground pointer-events-none absolute inset-0 z-10 flex items-center justify-center rounded-md text-sm font-medium"
        >
          {t('editor.edl.dropHint')}
        </div>
      )}
    </div>
  );
}
