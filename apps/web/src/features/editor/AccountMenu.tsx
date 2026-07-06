import { useTranslation } from 'react-i18next';
import { CircleUser, LogOut } from 'lucide-react';
import { Button } from '@components/ui/button';
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuItem,
  DropdownMenuSeparator,
} from '@components/ui/dropdown-menu';
import { useLogout } from '@features/auth/useAuth';

/** The right-side user/account icon menu. Functional this sprint: **Sign out**. The former "Folder
 *  management" item was removed when the standalone `/folders` route was retired in favor of the
 *  single workspace shell (FR-012). */
export function AccountMenu() {
  const { t } = useTranslation();
  const logout = useLogout();

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" aria-label={t('editor.account.open')}>
          <CircleUser />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuLabel>{t('editor.account.menu')}</DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem variant="destructive" onSelect={() => logout.mutate()}>
          <LogOut /> {t('auth.signOut')}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
