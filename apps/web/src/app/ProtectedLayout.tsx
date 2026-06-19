import { Navigate, Outlet } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useSession } from '@features/auth/useAuth';

/** Auth-guard layout route (§XVI): renders the protected outlet only for an authenticated session;
 *  otherwise redirects to sign-in. The guard lives here, not scattered across screens. */
export function ProtectedLayout() {
  const { t } = useTranslation();
  const session = useSession();

  if (session.isPending) {
    return (
      <p role="status" className="text-muted-foreground p-6 text-sm">
        {t('catalog.loading')}
      </p>
    );
  }

  if (session.data !== true) {
    return <Navigate to="/sign-in" replace />;
  }

  return <Outlet />;
}
