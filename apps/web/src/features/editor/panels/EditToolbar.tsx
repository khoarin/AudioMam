import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FilePlus2, Save, Upload } from 'lucide-react';
import { toast } from 'sonner';
import { ApiError } from '@lib/api';
import { errorCodeToI18nKey } from '@lib/errors';
import { Button } from '@components/ui/button';
import { useEditorStore } from '../editorStore';
import { useSaveEdit } from '../io/api';
import { SaveEditDialog } from '../dialogs/SaveEditDialog';
import { SavedEditsMenu } from './SavedEditsMenu';
import { ExportDialog } from '../dialogs/ExportDialog';

/**
 * Editor toolbar (Sprint 15, feature 023): New edit (FR-004), Save (name → upsert, FR-012), and the
 * saved-edits menu (open / rename / delete, FR-014). Shows the current edit's name + dirty marker.
 */
export function EditToolbar() {
  const { t } = useTranslation();
  const newEdit = useEditorStore((s) => s.newEdit);
  const markSaved = useEditorStore((s) => s.markSaved);
  const edl = useEditorStore((s) => s.edl);
  const name = useEditorStore((s) => s.name);
  const dirty = useEditorStore((s) => s.dirty);
  const save = useSaveEdit();
  const [saveOpen, setSaveOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const isEmpty = edl.tracks.every((track) => track.segments.length === 0);

  const confirmSave = (nextName: string) => {
    setSaveOpen(false);
    save.mutate(
      { name: nextName, document: edl },
      {
        onSuccess: (result) => {
          markSaved(result.id, result.name);
          toast.success(t('editor.edits.saved', { name: result.name }));
        },
        onError: (error) => {
          const code = error instanceof ApiError ? error.problem.code : undefined;
          toast.error(t(errorCodeToI18nKey(code)));
        },
      },
    );
  };

  return (
    <div data-slot="edit-toolbar" className="flex items-center gap-2">
      <Button type="button" variant="ghost" size="sm" onClick={newEdit}>
        <FilePlus2 className="size-4" aria-hidden />
        {t('editor.edl.newEdit')}
      </Button>
      <Button type="button" variant="ghost" size="sm" onClick={() => setSaveOpen(true)}>
        <Save className="size-4" aria-hidden />
        {t('editor.edits.save')}
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        onClick={() => setExportOpen(true)}
        disabled={isEmpty}
        title={isEmpty ? t('editor.export.emptyHint') : undefined}
      >
        <Upload className="size-4" aria-hidden />
        {t('editor.export.action')}
      </Button>
      <SavedEditsMenu />
      <span className="text-muted-foreground truncate text-xs">
        {name ?? t('editor.edl.unnamed')}
        {dirty ? ' •' : ''}
      </span>

      <SaveEditDialog
        open={saveOpen}
        onOpenChange={setSaveOpen}
        title={t('editor.edits.saveTitle')}
        initialName={name ?? undefined}
        confirmLabel={t('editor.edits.save')}
        onConfirm={confirmSave}
      />

      <ExportDialog open={exportOpen} onOpenChange={setExportOpen} />
    </div>
  );
}
