import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FolderOpen, PencilLine, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { ApiError, type EditSummary } from '@lib/api';
import { errorCodeToI18nKey } from '@lib/errors';
import { Button } from '@components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@components/ui/dropdown-menu';
import { useDeleteEdit, useEdits, useRenameEdit } from '../io/api';
import { openEdit } from '../io/openEdit';
import { SaveEditDialog } from '../dialogs/SaveEditDialog';
import { TooltipButton } from './TooltipButton';

/** Open / rename / delete the caller's saved edits (Sprint 15, feature 023 FR-014). */
export function SavedEditsMenu() {
  const { t } = useTranslation();
  const edits = useEdits();
  const del = useDeleteEdit();
  const rename = useRenameEdit();
  const [renaming, setRenaming] = useState<EditSummary | null>(null);

  const open = (id: string) => {
    void openEdit(id).catch((error) => {
      const code = error instanceof ApiError ? error.problem.code : undefined;
      toast.error(t(errorCodeToI18nKey(code)));
    });
  };

  const rows = edits.data ?? [];

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button type="button" variant="ghost" size="sm">
            <FolderOpen className="size-4" aria-hidden />
            {t('editor.edits.open')}
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="min-w-56">
          {rows.length === 0 ? (
            <DropdownMenuItem disabled>{t('editor.edits.empty')}</DropdownMenuItem>
          ) : (
            rows.map((edit) => (
              <div key={edit.id} className="flex items-center gap-1 px-1 py-0.5">
                <button
                  type="button"
                  className="hover:bg-accent min-w-0 flex-1 truncate rounded px-1 py-1 text-left text-sm"
                  onClick={() => open(edit.id)}
                >
                  {edit.name}
                </button>
                <TooltipButton
                  label={t('editor.edits.rename', { name: edit.name })}
                  className="hover:bg-accent text-muted-foreground rounded p-1"
                  onClick={() => setRenaming(edit)}
                >
                  <PencilLine className="size-3.5" aria-hidden />
                </TooltipButton>
                <TooltipButton
                  label={t('editor.edits.delete', { name: edit.name })}
                  className="hover:bg-accent text-muted-foreground rounded p-1"
                  onClick={() => del.mutate(edit.id)}
                >
                  <Trash2 className="size-3.5" aria-hidden />
                </TooltipButton>
              </div>
            ))
          )}
        </DropdownMenuContent>
      </DropdownMenu>

      <SaveEditDialog
        open={renaming !== null}
        onOpenChange={(next) => !next && setRenaming(null)}
        title={t('editor.edits.renameTitle')}
        initialName={renaming?.name}
        confirmLabel={t('editor.edits.renameConfirm')}
        onConfirm={(name) => {
          if (renaming) rename.mutate({ id: renaming.id, name });
          setRenaming(null);
        }}
      />
    </>
  );
}
