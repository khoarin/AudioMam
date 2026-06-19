import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import type { Folder } from '@lib/apiClient';
import { useCreateFolder } from './api';
import { FolderNameDialog } from './FolderNameDialog';

/** Create a folder — a new root (parent = null) or a child of `parent`. */
export function CreateFolderDialog({
  open,
  onOpenChange,
  parent,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  parent: Folder | null;
}) {
  const { t } = useTranslation();
  const create = useCreateFolder();

  return (
    <FolderNameDialog
      open={open}
      onOpenChange={onOpenChange}
      title={t('catalog.createTitle')}
      description={
        parent ? t('catalog.createUnder', { parent: parent.name }) : t('catalog.createRootDescription')
      }
      submitLabel={t('catalog.create')}
      onSubmit={async (name) => {
        await create.mutateAsync({ name, parentId: parent?.id ?? null });
        toast.success(t('catalog.created'));
      }}
    />
  );
}
