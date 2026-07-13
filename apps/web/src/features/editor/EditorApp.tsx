import { useTranslation } from 'react-i18next';
import { useThemeStore } from '@features/theme/themeStore';
import { EditorHeader } from './panels/EditorHeader';
import { TransportBar } from './panels/TransportBar';
import { EditorTimeline } from './timeline/EditorTimeline';
import { WaveformPlaceholder } from './timeline/WaveformPlaceholder';
import { MeterBridge } from './meters/MeterBridge';

/**
 * The Editor app shell — a full-screen / immersive surface that takes over the viewport (the
 * Management header + folder side nav are not shown). It defaults to the dark editor surface set
 * (§XV.a) while still honoring an explicit light preference, switching uniformly via the existing
 * theme tokens. Everything here is mock/empty — no audio, no engine (FR-002).
 */
export function EditorApp() {
  const { t } = useTranslation();
  const preference = useThemeStore((state) => state.preference);
  // Editor defaults to dark; an explicit user choice (light or dark) wins and switches the whole
  // surface uniformly because the data-theme scope wraps the entire editor.
  const editorTheme = preference ?? 'dark';

  return (
    <div
      data-theme={editorTheme}
      data-slot="editor-app"
      className="flex h-screen flex-col overflow-hidden bg-editor-surface-1 text-foreground"
    >
      <EditorHeader />
      <TransportBar />
      <p
        role="note"
        className="border-b border-border bg-editor-surface-2 px-3 py-1 text-xs text-muted-foreground"
      >
        {t('editor.previewNotice')}
      </p>
      <main aria-label={t('editor.appLabel')} className="flex min-h-0 flex-1 gap-2 p-2">
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <EditorTimeline />
          <WaveformPlaceholder />
        </div>
        <MeterBridge />
      </main>
    </div>
  );
}
