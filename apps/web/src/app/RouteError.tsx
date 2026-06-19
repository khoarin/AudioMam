import { Link, isRouteErrorResponse, useRouteError } from 'react-router-dom';
import { useTranslation } from 'react-i18next';

/** Route-level error boundary (§XVI): renders a graceful, localized message — never a blank/raw
 *  screen. A 404 response defers to the dedicated not-found copy. */
export function RouteError() {
  const { t } = useTranslation();
  const error = useRouteError();
  const is404 = isRouteErrorResponse(error) && error.status === 404;

  return (
    <main
      role="alert"
      className="mx-auto flex min-h-screen max-w-2xl flex-col items-center justify-center gap-3 p-6 text-center"
    >
      <h1 className="text-2xl font-semibold">
        {t(is404 ? 'errors.notFound.title' : 'errors.route.title')}
      </h1>
      {is404 && <p className="text-muted-foreground">{t('errors.notFound.body')}</p>}
      <Link to="/" className="text-primary underline-offset-4 hover:underline">
        {t('errors.route.home')}
      </Link>
    </main>
  );
}
