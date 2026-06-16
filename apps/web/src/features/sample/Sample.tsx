import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ApiError, getSample, logout, type SampleResult } from '../../lib/apiClient';
import { errorCodeToI18nKey } from '../../lib/errors';

export function Sample({ onSignOut }: { onSignOut: () => void }) {
  const { t } = useTranslation();
  const [result, setResult] = useState<SampleResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function run() {
    setError(null);
    try {
      setResult(await getSample());
    } catch (err) {
      const code = err instanceof ApiError ? err.problem.code : undefined;
      setError(t(errorCodeToI18nKey(code)));
    }
  }

  async function signOut() {
    await logout();
    onSignOut();
  }

  return (
    <section>
      <button onClick={run}>{t('sample.run')}</button>
      <button onClick={signOut}>{t('auth.signOut')}</button>
      {result && (
        <p>
          {t('sample.result')}: {result.value}
        </p>
      )}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
