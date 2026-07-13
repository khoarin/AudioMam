import { useTranslation } from 'react-i18next';
import { ThemeToggle } from '@features/theme/ThemeToggle';
import { EditorMenuBar } from './EditorMenuBar';
import { AccountMenu } from './AccountMenu';

/** The Editor app-shell header: left — the desktop-style menu bar; right — change-language,
 *  change-theme, and the user/account icon menu (FR-001a). Distinct from the toolbar/transport bar. */
export function EditorHeader() {
  const { t, i18n } = useTranslation();

  return (
    <header className="flex h-12 shrink-0 items-center justify-between gap-2 border-b border-border bg-editor-surface-2 px-3">
      <div className="flex items-center gap-3">
        <span className="text-sm font-semibold">{t('editor.appLabel')}</span>
        <EditorMenuBar />
      </div>
      <div className="flex items-center gap-2">
        <label className="flex items-center gap-2 text-sm text-muted-foreground">
          <span className="sr-only sm:not-sr-only">{t('language.label')}</span>
          <select
            aria-label={t('language.label')}
            className="rounded-(--radius) border border-border bg-background px-2 py-1"
            value={i18n.language}
            onChange={(event) => void i18n.changeLanguage(event.target.value)}
          >
            <option value="en">{t('language.en')}</option>
            <option value="vi">{t('language.vi')}</option>
          </select>
        </label>
        <ThemeToggle />
        <AccountMenu />
      </div>
    </header>
  );
}
