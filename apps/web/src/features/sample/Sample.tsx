import { useTranslation } from 'react-i18next';
import { ApiError } from '../../lib/apiClient';
import { errorCodeToI18nKey } from '../../lib/errors';
import { Button } from '@/components/ui/button';
import { useLogout } from '../auth/useAuth';
import { useSampleOperation } from './useSampleOperation';

export function Sample({ onSignOut }: { onSignOut: () => void }) {
  const { t } = useTranslation();
  const sample = useSampleOperation();
  const logout = useLogout();

  function handleSignOut() {
    logout.mutate(undefined, { onSuccess: onSignOut });
  }

  const errorKey = sample.isError
    ? errorCodeToI18nKey(sample.error instanceof ApiError ? sample.error.problem.code : undefined)
    : null;

  return (
    <section className="flex flex-col items-center gap-3">
      <div className="flex gap-2">
        <Button onClick={() => sample.mutate()} disabled={sample.isPending}>
          {t('sample.run')}
        </Button>
        <Button variant="ghost" onClick={handleSignOut}>
          {t('auth.signOut')}
        </Button>
      </div>
      {sample.data && (
        <p className="text-foreground">
          {t('sample.result')}: {sample.data.value}
        </p>
      )}
      {errorKey && (
        <p role="alert" className="text-destructive text-sm">
          {t(errorKey)}
        </p>
      )}
    </section>
  );
}
