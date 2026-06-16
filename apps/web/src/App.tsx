import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { SignIn } from './features/auth/SignIn';
import { Sample } from './features/sample/Sample';

export default function App() {
  const { t, i18n } = useTranslation();
  const [authenticated, setAuthenticated] = useState(false);

  return (
    <main>
      <header>
        <h1>{t('app.title')}</h1>
        <label>
          {t('language.label')}:{' '}
          <select value={i18n.language} onChange={(e) => void i18n.changeLanguage(e.target.value)}>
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
