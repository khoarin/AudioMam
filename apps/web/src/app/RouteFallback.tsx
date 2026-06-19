import { useTranslation } from 'react-i18next';

/** Suspense fallback shown while a lazily-loaded route chunk resolves (§V/§XVI). */
export function RouteFallback() {
  const { t } = useTranslation();
  return (
    <div
      role="status"
      className="text-muted-foreground flex min-h-screen items-center justify-center p-6 text-sm"
    >
      {t('catalog.loading')}
    </div>
  );
}
