import { Navigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ThemeToggle } from '@features/theme/ThemeToggle';
import { useSession } from './useAuth';
import { SignIn } from './SignIn';

/** The `/sign-in` route — the unauthenticated landing. Once a session exists it redirects to the
 *  post-login home (`/`), which resolves to the editor or the folder view per the runtime flag. */
export function SignInRoute() {
  const { t, i18n } = useTranslation();
  const session = useSession();

  if (session.data === true) {
    return <Navigate to="/" replace />;
  }

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-2xl flex-col gap-6 p-6">
      <header className="flex items-center justify-between gap-2">
        <h1 className="text-2xl font-semibold">{t('app.title')}</h1>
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
        </div>
      </header>
      <SignIn />
    </main>
  );
}
