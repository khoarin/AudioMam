import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useQueryClient } from '@tanstack/react-query';
import { FolderInput, Save } from 'lucide-react';
import { toast } from 'sonner';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@components/ui/dialog';
import { Button } from '@components/ui/button';
import { DestinationPickerDialog } from '@features/catalog/browser/DestinationPickerDialog';
import { catalogKeys } from '@features/catalog/api';
import { useEditorStore } from '../editorStore';
import { resaveVirtualEdl, saveVirtualEdlAs, type VirtualEdlOutcome } from '../io/virtualEdl';

/**
 * Save-as-virtual-EDL dialog (Sprint 22 US4, FR-011/FR-012): persist the working edit as a
 * first-class catalog file (kind=edl, no media). When the edit is already BOUND to a virtual file,
 * the primary action re-saves it IN PLACE (Q8) and Save-as-new mints another; otherwise a folder +
 * name create the first one. The success confirmation states the FR-013 reversibility distinction.
 */
export function SaveVirtualEdlDialog({ open, onOpenChange }: Readonly<{ open: boolean; onOpenChange: (open: boolean) => void }>) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const editName = useEditorStore((s) => s.name);
  const virtualFileId = useEditorStore((s) => s.virtualFileId);

  const [folder, setFolder] = useState<{ id: string; name: string } | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const effectiveName = name.trim() || editName || t('editor.virtualEdl.defaultName');

  const finish = (outcome: VirtualEdlOutcome, folderId?: string): void => {
    setBusy(false);
    if (outcome.kind === 'saved') {
      if (folderId) void queryClient.invalidateQueries({ queryKey: catalogKeys.contents(folderId) });
      toast.success(t('editor.virtualEdl.done', { name: outcome.file.name }), {
        description: t('editor.virtualEdl.reversibility'),
      });
      onOpenChange(false);
    } else if (outcome.kind === 'failed') {
      setError(t(`editor.virtualEdl.error_${outcome.reason}`));
    }
  };

  const saveInPlace = async (): Promise<void> => {
    setBusy(true);
    setError(null);
    finish(await resaveVirtualEdl());
  };

  const saveAsNew = async (): Promise<void> => {
    if (!folder) {
      setError(t('editor.virtualEdl.errorNoFolder'));
      return;
    }
    setBusy(true);
    setError(null);
    finish(await saveVirtualEdlAs(folder.id, effectiveName), folder.id);
  };

  return (
    <>
      <Dialog open={open} onOpenChange={(next) => !busy && onOpenChange(next)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t('editor.virtualEdl.title')}</DialogTitle>
          </DialogHeader>

          <p className="text-editor-text-2 text-xs">{t('editor.virtualEdl.hint')}</p>

          {virtualFileId && (
            <div className="border-border flex items-center justify-between gap-2 rounded-md border p-2 text-sm">
              <span className="text-editor-text-2 truncate text-xs">
                {t('editor.virtualEdl.boundTo', { name: editName ?? '' })}
              </span>
              <Button type="button" size="sm" disabled={busy} onClick={() => void saveInPlace()}>
                <Save className="size-4" aria-hidden />
                {t('editor.virtualEdl.saveInPlace')}
              </Button>
            </div>
          )}

          <div className="flex items-center gap-2 text-sm">
            <Button type="button" variant="outline" disabled={busy} onClick={() => setPickerOpen(true)}>
              <FolderInput className="size-4" aria-hidden />
              {t('editor.virtualEdl.chooseFolder')}
            </Button>
            <span className="text-editor-text-2 truncate text-xs">
              {folder ? folder.name : t('editor.virtualEdl.noFolder')}
            </span>
          </div>

          <label className="flex flex-col gap-1 text-sm">
            <span className="text-editor-text-2 text-xs font-medium">{t('editor.virtualEdl.name')}</span>
            <input
              type="text"
              value={name}
              placeholder={effectiveName}
              maxLength={120}
              disabled={busy}
              onChange={(e) => setName(e.target.value)}
              className="border-border focus-visible:ring-ring rounded-md border bg-transparent px-2 py-1 text-sm focus-visible:ring-2 focus-visible:outline-none"
            />
          </label>

          {/* FR-013: the file is removed via the catalog trash — editor undo does not affect it. */}
          <p className="text-editor-text-2 text-xs">{t('editor.virtualEdl.reversibility')}</p>

          {error && (
            <span role="alert" className="text-state-record text-xs">
              {error}
            </span>
          )}

          <DialogFooter>
            <Button type="button" variant="ghost" disabled={busy} onClick={() => onOpenChange(false)}>
              {t('editor.virtualEdl.close')}
            </Button>
            <Button type="button" onClick={() => void saveAsNew()} disabled={busy}>
              <Save className="size-4" aria-hidden />
              {virtualFileId ? t('editor.virtualEdl.saveAsNew') : t('editor.virtualEdl.save')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <DestinationPickerDialog
        open={pickerOpen}
        onOpenChange={setPickerOpen}
        title={t('editor.virtualEdl.chooseFolder')}
        confirmLabel={t('editor.virtualEdl.useFolder')}
        onConfirm={(picked) => {
          setFolder({ id: picked.id, name: picked.name });
          setPickerOpen(false);
        }}
      />
    </>
  );
}
