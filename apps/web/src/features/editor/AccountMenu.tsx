import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { CircleUser, FolderTree, LogOut } from 'lucide-react';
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

/** The right-side user/account icon menu. Functional this sprint: Sign out, and Folder management
 *  (navigates to the Management app shell at /folders). Replaces the standalone sign-out button (FR-001a). */
export function AccountMenu() {
  const { t } = useTranslation();
  const logout = useLogout();
  const navigate = useNavigate();

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" aria-label={t('editor.account.open')}>
          <CircleUser />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuLabel>{t('editor.account.menu')}</DropdownMenuLabel>
        <DropdownMenuItem onSelect={() => navigate('/folders')}>
          <FolderTree /> {t('editor.account.folderManagement')}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem variant="destructive" onSelect={() => logout.mutate()}>
          <LogOut /> {t('auth.signOut')}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
