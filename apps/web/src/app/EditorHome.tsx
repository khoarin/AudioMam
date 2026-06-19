import { Navigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useFeatureFlag } from '@features/featureFlags/useFeatureFlag';
import { EditorApp } from '@features/editor/EditorApp';

/** The post-login home (`/`). When the runtime `Editor` flag is on, the immersive editor is the home;
 *  when off, redirect to the folder view so users are never stranded on hidden work (FR-003/§XVI). */
export function EditorHome() {
  const { t } = useTranslation();
  const { enabled, isPending } = useFeatureFlag('Editor');

  if (isPending) {
    return (
      <p role="status" className="text-muted-foreground p-6 text-sm">
        {t('catalog.loading')}
      </p>
    );
  }

  return enabled ? <EditorApp /> : <Navigate to="/folders" replace />;
}
