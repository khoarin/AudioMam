import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';

/** Catch-all 404 route (§XVI). */
export function NotFound() {
  const { t } = useTranslation();
  return (
    <main className="mx-auto flex min-h-screen max-w-2xl flex-col items-center justify-center gap-3 p-6 text-center">
      <h1 className="text-2xl font-semibold">{t('errors.notFound.title')}</h1>
      <p className="text-muted-foreground">{t('errors.notFound.body')}</p>
      <Link to="/" className="text-primary underline-offset-4 hover:underline">
        {t('errors.notFound.home')}
      </Link>
    </main>
  );
}
