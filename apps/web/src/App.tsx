import { useTranslation } from 'react-i18next';
import { cn } from '@lib/utils';
import { Button } from '@components/ui/button';
import { SignIn } from '@features/auth/SignIn';
import { useLogout, useSession } from '@features/auth/useAuth';
import { FolderTreePanel } from '@features/catalog/FolderTreePanel';
import { ThemeToggle } from '@features/theme/ThemeToggle';
import { useApplyTheme } from '@features/theme/useApplyTheme';
import { Showcase } from '@app/Showcase';
import { isShowcaseEnabled } from '@app/showcaseFlag';

export default function App() {
  const { t, i18n } = useTranslation();
  const session = useSession();
  const authenticated = session.data === true;
  const logout = useLogout();

  // Keep <html data-theme> in sync at the app root (the single theme applier).
  useApplyTheme();

  if (isShowcaseEnabled()) {
    return <Showcase />;
  }

  const signOut = () => logout.mutate();

  return (
    <main
      className={cn(
        'mx-auto flex min-h-screen w-full flex-col gap-6 p-6',
        authenticated ? 'max-w-6xl' : 'max-w-2xl',
      )}
    >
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
          {authenticated && (
            <Button variant="outline" size="sm" onClick={signOut}>
              {t('auth.signOut')}
            </Button>
          )}
        </div>
      </header>

      {session.isPending ? (
        <p role="status" className="text-muted-foreground p-6 text-sm">
          {t('catalog.loading')}
        </p>
      ) : authenticated ? (
        <FolderTreePanel />
      ) : (
        // The session query (set by useLogin on success) drives the authenticated view.
        <SignIn onSignedIn={() => undefined} />
      )}
    </main>
  );
}
