import { useTranslation } from 'react-i18next';
import { Button } from '@components/ui/button';
import { useLogout } from '@features/auth/useAuth';
import { FolderTreePanel } from '@features/catalog/FolderTreePanel';
import { ThemeToggle } from '@features/theme/ThemeToggle';

/**
 * The Management app shell (S2/S3): header (title + language/theme/sign-out) and the folder view.
 * Reached at `/folders` (and from the editor's account menu) for an authenticated user — the route's
 * `ProtectedLayout` guarantees the session, so there is no sign-in branch here.
 */
export function ManagementApp() {
  const { t, i18n } = useTranslation();
  const logout = useLogout();

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-6xl flex-col gap-6 p-6">
      <header className="flex items-center justify-between gap-2">
        <h1 className="text-2xl font-semibold">{t('app.title')}</h1>
        <div className="flex items-center gap-2">
          <label className="text-muted-foreground flex items-center gap-2 text-sm">
            {t('language.label')}
            <select
              className="border-border bg-background rounded-(--radius) border px-2 py-1"
              value={i18n.language}
              onChange={(event) => void i18n.changeLanguage(event.target.value)}
            >
              <option value="en">{t('language.en')}</option>
              <option value="vi">{t('language.vi')}</option>
            </select>
          </label>
          <ThemeToggle />
          <Button variant="outline" size="sm" onClick={() => logout.mutate()}>
            {t('auth.signOut')}
          </Button>
        </div>
      </header>

      <FolderTreePanel />
    </main>
  );
}
