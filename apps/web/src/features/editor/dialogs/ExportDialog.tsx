import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Download } from 'lucide-react';
import { toast } from 'sonner';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@components/ui/dialog';
import { Button } from '@components/ui/button';
import { useEditorStore } from '../editorStore';
import {
  downloadExport,
  isCancellation,
  toExportErrorReason,
  watchFolderExport,
  type ExportErrorReason,
  type ExportStage,
} from '../io/exportEdit';
import type { ExportDestination, ExportFormat } from '../exportTypes';

/**
 * Editor export dialog (feature 029 US1). Pick a format (MP3 / Broadcast WAV) and download the
 * flattened current edit. Destination is Download this story; the Watch folder destination is added
 * in US2. Reads the edit + its source resolution from the editor store; renders + uploads via
 * `downloadExport`. Reachable from the toolbar Export button and File ▸ Export.
 */

const ERROR_KEY: Record<ExportErrorReason, string> = {
  empty: 'editor.export.errorEmpty',
  'unresolved-source': 'editor.export.errorUnresolved',
  'too-large': 'editor.export.errorTooLarge',
  'transcode-failed': 'editor.export.errorTranscode',
  'sink-unavailable': 'editor.export.errorSink',
  failed: 'editor.export.errorFailed',
};

const FORMATS: readonly ExportFormat[] = ['mp3', 'bwf'];
const DESTINATIONS: readonly ExportDestination[] = ['download', 'watch-folder'];

export function ExportDialog({ open, onOpenChange }: Readonly<{ open: boolean; onOpenChange: (open: boolean) => void }>) {
  const { t } = useTranslation();
  const edl = useEditorStore((s) => s.edl);
  const name = useEditorStore((s) => s.name);
  const savedId = useEditorStore((s) => s.savedId);
  const sourceInfo = useEditorStore((s) => s.sourceInfo);
  const unresolvedSourceIds = useEditorStore((s) => s.unresolvedSourceIds);

  const [format, setFormat] = useState<ExportFormat>('mp3');
  const [destination, setDestination] = useState<ExportDestination>('download');
  const [busy, setBusy] = useState(false);
  const [stage, setStage] = useState<ExportStage | null>(null);
  const [error, setError] = useState<ExportErrorReason | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const run = async (): Promise<void> => {
    const controller = new AbortController();
    abortRef.current = controller;
    setBusy(true);
    setError(null);
    const ctx = { edl, name: name ?? t('editor.edl.unnamed'), savedId, sourceInfo, unresolvedSourceIds };
    const opts = { signal: controller.signal, onStage: setStage };
    try {
      if (destination === 'watch-folder') {
        const result = await watchFolderExport(ctx, format, {}, opts);
        toast.success(t('editor.export.watchDone', { name: result.exportedAs }));
      } else {
        await downloadExport(ctx, format, {}, opts);
      }
      onOpenChange(false);
    } catch (err) {
      if (!isCancellation(err)) setError(toExportErrorReason(err)); // a user cancel is not an error
    } finally {
      setBusy(false);
      setStage(null);
      abortRef.current = null;
    }
  };

  const cancel = (): void => abortRef.current?.abort();

  return (
    <Dialog open={open} onOpenChange={(next) => !busy && onOpenChange(next)}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t('editor.export.title')}</DialogTitle>
        </DialogHeader>

        <fieldset className="flex flex-col gap-2" disabled={busy}>
          <legend className="text-editor-text-2 mb-1 text-xs font-medium">{t('editor.export.format')}</legend>
          {FORMATS.map((f) => (
            <label key={f} className="flex items-center gap-2 text-sm">
              <input
                type="radio"
                name="export-format"
                value={f}
                checked={format === f}
                onChange={() => setFormat(f)}
              />
              {t(`editor.export.format_${f}`)}
            </label>
          ))}
        </fieldset>

        <fieldset className="flex flex-col gap-2" disabled={busy}>
          <legend className="text-editor-text-2 mb-1 text-xs font-medium">{t('editor.export.destination')}</legend>
          {DESTINATIONS.map((d) => (
            <label key={d} className="flex items-center gap-2 text-sm">
              <input
                type="radio"
                name="export-destination"
                value={d}
                checked={destination === d}
                onChange={() => setDestination(d)}
              />
              {t(`editor.export.destination_${d}`)}
            </label>
          ))}
        </fieldset>

        {error && (
          <span role="alert" className="text-state-record text-xs">
            {t(ERROR_KEY[error])}
          </span>
        )}

        {busy && stage && (
          <span role="status" className="text-editor-text-2 text-xs">
            {t(`editor.export.stage_${stage}`)}
          </span>
        )}

        <DialogFooter>
          {busy ? (
            <Button type="button" variant="ghost" onClick={cancel}>
              {t('editor.export.cancel')}
            </Button>
          ) : (
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              {t('editor.export.close')}
            </Button>
          )}
          <Button type="button" onClick={() => void run()} disabled={busy}>
            <Download className="size-4" aria-hidden />
            {busy
              ? t('editor.export.exporting')
              : destination === 'watch-folder'
                ? t('editor.export.exportAction')
                : t('editor.export.download')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
