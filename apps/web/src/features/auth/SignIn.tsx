import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { ApiError, login } from '../../lib/apiClient';
import { errorCodeToI18nKey } from '../../lib/errors';

export function SignIn({ onSignedIn }: { onSignedIn: () => void }) {
  const { t } = useTranslation();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await login(username, password);
      onSignedIn();
    } catch (err) {
      const code = err instanceof ApiError ? err.problem.code : undefined;
      setError(t(errorCodeToI18nKey(code)));
    }
  }

  return (
    <form onSubmit={submit}>
      <label>
        {t('auth.username')}
        <input value={username} onChange={(e) => setUsername(e.target.value)} />
      </label>
      <label>
        {t('auth.password')}
        <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} />
      </label>
      <button type="submit">{t('auth.signIn')}</button>
      {error && <p role="alert">{error}</p>}
    </form>
  );
}
