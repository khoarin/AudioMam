import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { SignIn } from './features/auth/SignIn';
import { Sample } from './features/sample/Sample';

export default function App() {
  const { t, i18n } = useTranslation();
  const [authenticated, setAuthenticated] = useState(false);

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-2xl flex-col gap-6 p-6">
      <header className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">{t('app.title')}</h1>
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
      </header>

      {authenticated ? (
        <Sample onSignOut={() => setAuthenticated(false)} />
      ) : (
        <SignIn onSignedIn={() => setAuthenticated(true)} />
      )}
    </main>
  );
}
