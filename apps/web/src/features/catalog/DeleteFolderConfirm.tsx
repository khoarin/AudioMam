import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import type { Folder } from '@lib/apiClient';
import { ApiError } from '@lib/apiClient';
import { errorCodeToI18nKey } from '@lib/errors';
import { Button } from '@components/ui/button';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@components/ui/dialog';
import { useDeleteFolder } from './api';

/** Confirm soft-delete of a folder and its contents (recoverable). Cancel is a no-op (FR-005). */
export function DeleteFolderConfirm({
  open,
  onOpenChange,
  folder,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  folder: Folder | null;
}) {
  const { t } = useTranslation();
  const remove = useDeleteFolder();

  if (!folder) return null;

  const confirm = async () => {
    try {
      await remove.mutateAsync({ id: folder.id, parentId: folder.parentId });
      toast.success(t('catalog.deleted'));
      onOpenChange(false);
    } catch (error) {
      const code = error instanceof ApiError ? error.problem.code : undefined;
      toast.error(t(errorCodeToI18nKey(code)));
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('catalog.deleteTitle')}</DialogTitle>
          <DialogDescription>{t('catalog.deleteDescription', { name: folder.name })}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <DialogClose asChild>
            <Button type="button" variant="outline">
              {t('catalog.cancel')}
            </Button>
          </DialogClose>
          <Button type="button" variant="destructive" disabled={remove.isPending} onClick={confirm}>
            {t('catalog.confirmDelete')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
