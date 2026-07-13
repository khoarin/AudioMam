import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useQueryClient } from '@tanstack/react-query';
import { FolderInput, Save } from 'lucide-react';
import { toast } from 'sonner';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@components/ui/dialog';
import { Button } from '@components/ui/button';
import { DestinationPickerDialog } from '@features/catalog/browser/DestinationPickerDialog';
import { catalogKeys } from '@features/catalog/api';
import { useEditorStore } from '../editorStore';
import { useSelectionStore } from '../selectionStore';
import { useTransportStore } from '../transportStore';
import { type SaveOutcome, type SaveScope, saveToCatalog } from '../io/saveToCatalog';

/**
 * Save-into-catalog dialog (Sprint 22 US3, FR-008/FR-009): pick a SCOPE (whole edit / the transport
 * time-range as an all-tracks mixdown / exactly one selected segment), a destination folder (the
 * Sprint-10 picker), a name, and the stored FORMAT (PCM WAV | BWF — clarification Q6). The success
 * confirmation states the FR-013 reversibility distinction: the file is removed via the catalog
 * trash — editor undo does not affect it. Progress + cancel; the editor stays interactive.
 */

const SCOPES: readonly SaveScope[] = ['edit', 'selection', 'segment'];
const FORMATS = ['pcm_wav', 'bwf'] as const;

export function SaveToCatalogDialog({ open, onOpenChange }: Readonly<{ open: boolean; onOpenChange: (open: boolean) => void }>) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const editName = useEditorStore((s) => s.name);
  const hasRange = useTransportStore((s) => s.selection !== null && s.selection.inFrames !== s.selection.outFrames);
  const singleSelected = useSelectionStore((s) => s.selected.length === 1);

  const [scope, setScope] = useState<SaveScope>('edit');
  const [folder, setFolder] = useState<{ id: string; name: string } | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [name, setName] = useState('');
  const [format, setFormat] = useState<(typeof FORMATS)[number]>('pcm_wav');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const scopeEnabled = (s: SaveScope): boolean => (s === 'selection' ? hasRange : s === 'segment' ? singleSelected : true);
  const effectiveName = name.trim() || editName || t('editor.saveToCatalog.defaultName');

  const run = async (): Promise<void> => {
    if (!folder) {
      setError(t('editor.saveToCatalog.errorNoFolder'));
      return;
    }
    const controller = new AbortController();
    abortRef.current = controller;
    setBusy(true);
    setError(null);
    const outcome: SaveOutcome = await saveToCatalog(
      { scope, folderId: folder.id, name: effectiveName, format },
      {},
      controller.signal,
    );
    setBusy(false);
    abortRef.current = null;
    if (outcome.kind === 'saved') {
      void queryClient.invalidateQueries({ queryKey: catalogKeys.contents(folder.id) });
      // FR-013: state the reversibility distinction — catalog trash, not editor undo.
      toast.success(t('editor.saveToCatalog.done', { name: outcome.file.name, folder: folder.name }), {
        description: t('editor.saveToCatalog.reversibility'),
      });
      onOpenChange(false);
    } else if (outcome.kind === 'refused') {
      setError(t(`editor.saveToCatalog.errorScope_${scope}`));
    } else if (outcome.kind === 'failed') {
      setError(t(`editor.saveToCatalog.error_${outcome.reason}`));
    }
    // cancelled → close silently is wrong (the user may retry); just clear the busy state.
  };

  return (
    <>
      <Dialog open={open} onOpenChange={(next) => !busy && onOpenChange(next)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t('editor.saveToCatalog.title')}</DialogTitle>
          </DialogHeader>

          <fieldset className="flex flex-col gap-2" disabled={busy}>
            <legend className="text-editor-text-2 mb-1 text-xs font-medium">{t('editor.saveToCatalog.scope')}</legend>
            {SCOPES.map((s) => (
              <label key={s} className="flex items-center gap-2 text-sm">
                <input
                  type="radio"
                  name="save-scope"
                  value={s}
                  checked={scope === s}
                  disabled={!scopeEnabled(s)}
                  onChange={() => setScope(s)}
                />
                {t(`editor.saveToCatalog.scope_${s}`)}
              </label>
            ))}
          </fieldset>

          <div className="flex items-center gap-2 text-sm">
            <Button type="button" variant="outline" disabled={busy} onClick={() => setPickerOpen(true)}>
              <FolderInput className="size-4" aria-hidden />
              {t('editor.saveToCatalog.chooseFolder')}
            </Button>
            <span className="text-editor-text-2 truncate text-xs">
              {folder ? folder.name : t('editor.saveToCatalog.noFolder')}
            </span>
          </div>

          <label className="flex flex-col gap-1 text-sm">
            <span className="text-editor-text-2 text-xs font-medium">{t('editor.saveToCatalog.name')}</span>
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

          <fieldset className="flex flex-col gap-2" disabled={busy}>
            <legend className="text-editor-text-2 mb-1 text-xs font-medium">{t('editor.saveToCatalog.format')}</legend>
            {FORMATS.map((f) => (
              <label key={f} className="flex items-center gap-2 text-sm">
                <input
                  type="radio"
                  name="save-format"
                  value={f}
                  checked={format === f}
                  onChange={() => setFormat(f)}
                />
                {t(`editor.saveToCatalog.format_${f}`)}
              </label>
            ))}
          </fieldset>

          {/* FR-013 reversibility distinction, visible before saving too. */}
          <p className="text-editor-text-2 text-xs">{t('editor.saveToCatalog.reversibility')}</p>

          {error && (
            <span role="alert" className="text-state-record text-xs">
              {error}
            </span>
          )}
          {busy && (
            <span role="status" className="text-editor-text-2 text-xs">
              {t('editor.saveToCatalog.saving')}
            </span>
          )}

          <DialogFooter>
            {busy ? (
              <Button type="button" variant="ghost" onClick={() => abortRef.current?.abort()}>
                {t('editor.saveToCatalog.cancel')}
              </Button>
            ) : (
              <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
                {t('editor.saveToCatalog.close')}
              </Button>
            )}
            <Button type="button" onClick={() => void run()} disabled={busy}>
              <Save className="size-4" aria-hidden />
              {busy ? t('editor.saveToCatalog.saving') : t('editor.saveToCatalog.save')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <DestinationPickerDialog
        open={pickerOpen}
        onOpenChange={setPickerOpen}
        title={t('editor.saveToCatalog.chooseFolder')}
        confirmLabel={t('editor.saveToCatalog.useFolder')}
        onConfirm={(picked) => {
          setFolder({ id: picked.id, name: picked.name });
          setPickerOpen(false);
        }}
      />
    </>
  );
}
