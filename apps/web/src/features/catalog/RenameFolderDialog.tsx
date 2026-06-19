import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import type { Folder } from '@lib/apiClient';
import { useRenameFolder } from './api';
import { FolderNameDialog } from './FolderNameDialog';

export function RenameFolderDialog({
  open,
  onOpenChange,
  folder,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  folder: Folder | null;
}) {
  const { t } = useTranslation();
  const rename = useRenameFolder();

  if (!folder) return null;

  return (
    <FolderNameDialog
      open={open}
      onOpenChange={onOpenChange}
      title={t('catalog.renameTitle')}
      description={t('catalog.renameDescription', { name: folder.name })}
      submitLabel={t('catalog.rename')}
      defaultName={folder.name}
      onSubmit={async (name) => {
        await rename.mutateAsync({ id: folder.id, name });
        toast.success(t('catalog.renamed'));
      }}
    />
  );
}
