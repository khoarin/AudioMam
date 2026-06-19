import { useTranslation } from 'react-i18next';
import { AudioWaveform } from 'lucide-react';
import { WaveformCanvas } from '@components/editor/WaveformCanvas';

/** The "no audio loaded" state shown in the waveform-canvas region this sprint (FR-002). Clear and
 *  intentional — never a blank or error-looking screen. */
export function WaveformPlaceholder() {
  const { t } = useTranslation();

  return (
    <WaveformCanvas label={t('editor.waveform.label')} className="min-h-36">
      <div aria-hidden className="pointer-events-none absolute inset-x-0 top-1/2 h-px bg-border" />
      <div className="relative flex flex-col items-center gap-1 text-center text-muted-foreground">
        <AudioWaveform className="size-8" />
        <p className="text-sm font-medium">{t('editor.waveform.empty')}</p>
        <p className="text-xs">{t('editor.waveform.emptyHint')}</p>
      </div>
    </WaveformCanvas>
  );
}
