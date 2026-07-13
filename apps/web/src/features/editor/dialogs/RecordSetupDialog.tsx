import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { Folder } from '@lib/api';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@components/ui/dialog';
import { Button } from '@components/ui/button';
import { Input } from '@components/ui/input';
import type { InputAccessError } from '../platform';
import type { StereoLevel } from '../engine/recordingSession';
import type { RecordConfig } from '../recordConfig';
import { DeviceSelect } from '../panels/DeviceSelect';
import { InputLevelIndicator } from '../meters/InputLevelIndicator';
import { RecordFolderPicker } from './RecordFolderPicker';

/**
 * Step 1 of the recorder (spec 028 rework): the setup dialog. Permission is requested up front (the
 * parent acquires the input on open), so the mic-working **input level indicator** is live before the
 * user commits. Here the user picks the input device and the destination — a **new file** in a folder
 * chosen right in this popup, with a file name — then presses **Continue** to open the recording
 * dialog. No capture happens yet.
 */

const ERROR_KEY: Record<InputAccessError, string> = {
  denied: 'editor.recording.errorDenied',
  'no-device': 'editor.recording.errorNoDevice',
  'insecure-context': 'editor.recording.errorInsecure',
  unavailable: 'editor.recording.errorUnavailable',
};

export function RecordSetupDialog({
  open,
  onCancel,
  level,
  deviceId,
  onDeviceChange,
  ready,
  error,
  onContinue,
}: Readonly<{
  open: boolean;
  onCancel: () => void;
  level: StereoLevel;
  deviceId: string | null;
  onDeviceChange: (deviceId: string | null) => void;
  ready: boolean;
  error: InputAccessError | null;
  onContinue: (config: RecordConfig) => void;
}>) {
  const { t } = useTranslation();
  const [folder, setFolder] = useState<Folder | null>(null);
  const [fileName, setFileName] = useState('');

  const canContinue = ready && Boolean(folder) && fileName.trim().length > 0;

  const handleContinue = (): void => {
    if (folder && fileName.trim()) onContinue({ folderId: folder.id, fileName: fileName.trim() });
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onCancel()}>
      <DialogContent className="max-h-[85vh] w-[92vw] max-w-lg overflow-y-auto sm:w-full sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t('editor.recording.setupTitle')}</DialogTitle>
        </DialogHeader>

        <div className="flex flex-col gap-4">
          {/* Input device + live "mic working" indicator (permission already requested on open). */}
          <div className="flex flex-col gap-2">
            <DeviceSelect deviceId={deviceId} onChange={onDeviceChange} refreshKey={ready} />
            {error ? (
              <span role="alert" className="text-state-record text-xs">
                {t(ERROR_KEY[error])}
              </span>
            ) : ready ? (
              <InputLevelIndicator level={level} />
            ) : (
              <span role="status" className="text-muted-foreground text-xs">
                {t('editor.recording.requestingInput')}
              </span>
            )}
          </div>

          {/* Destination: a new file in the chosen folder. */}
          <div className="flex flex-col gap-1">
            <span className="text-editor-text-2 text-xs">{t('editor.recording.chooseFolder')}</span>
            <RecordFolderPicker selectedId={folder?.id ?? null} onSelect={setFolder} />
          </div>

          <label className="flex flex-col gap-1 text-sm">
            <span className="text-editor-text-2 text-xs">{t('editor.recording.fileName')}</span>
            <Input
              aria-label={t('editor.recording.fileName')}
              value={fileName}
              maxLength={120}
              placeholder={t('editor.recording.fileNamePlaceholder')}
              onChange={(e) => setFileName(e.target.value)}
            />
          </label>

          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={onCancel}>
              {t('editor.recording.cancel')}
            </Button>
            <Button type="button" disabled={!canContinue} onClick={handleContinue}>
              {t('editor.recording.continue')}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
