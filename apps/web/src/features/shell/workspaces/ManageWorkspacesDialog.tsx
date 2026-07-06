import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import type { WorkspaceSummary } from '@lib/apiClient';
import { Button } from '@components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@components/ui/dialog';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@components/ui/alert-dialog';
import { useDeleteWorkspace, useSetDefaultWorkspace, useUpdateWorkspace, useWorkspaces } from './api';
import { SaveWorkspaceDialog } from './SaveWorkspaceDialog';

interface ManageWorkspacesDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Called after a successful delete so the caller can walk the fallback chain (FR-006). */
  onDeleted: (workspaceId: string) => void;
}

/**
 * Workspace housekeeping (US3 / FR-006): rename, delete (with confirmation), and moving the default
 * marker. The built-in default is listed for orientation but offers no actions — it cannot be
 * renamed, deleted, or overwritten by construction. Failures leave everything untouched with a
 * toast (FR-012).
 */
export function ManageWorkspacesDialog({ open, onOpenChange, onDeleted }: ManageWorkspacesDialogProps) {
  const { t } = useTranslation();
  const { data: workspaces } = useWorkspaces();
  const updateMutation = useUpdateWorkspace();
  const deleteMutation = useDeleteWorkspace();
  const setDefaultMutation = useSetDefaultWorkspace();
  const [renameTarget, setRenameTarget] = useState<WorkspaceSummary | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<WorkspaceSummary | null>(null);

  const confirmDelete = () => {
    const target = deleteTarget;
    setDeleteTarget(null);
    if (!target) return;
    deleteMutation.mutate(target.id, {
      onSuccess: () => {
        toast.success(t('shell.workspaces.toasts.deleted', { name: target.name }));
        onDeleted(target.id);
      },
      onError: () => toast.error(t('shell.workspaces.toasts.actionFailed')),
    });
  };

  const setDefault = (workspace: WorkspaceSummary) =>
    setDefaultMutation.mutate(workspace.id, {
      onSuccess: () =>
        toast.success(t('shell.workspaces.toasts.defaultSet', { name: workspace.name })),
      onError: () => toast.error(t('shell.workspaces.toasts.actionFailed')),
    });

  const defaultBadge = (
    <span className="border-border text-muted-foreground rounded-(--radius) border px-1.5 py-0.5 text-xs">
      {t('shell.workspaces.manageDialog.defaultBadge')}
    </span>
  );

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent aria-describedby={undefined}>
          <DialogHeader>
            <DialogTitle>{t('shell.workspaces.manageDialog.title')}</DialogTitle>
          </DialogHeader>
          <ul className="flex flex-col gap-1">
            {/* The built-in default: always present, no actions (FR-006 by construction). */}
            <li className="flex h-9 items-center gap-2 px-1 text-sm">
              <span className="flex-1">{t('shell.workspaces.builtin')}</span>
              {defaultBadge}
            </li>
            {(workspaces ?? []).map((workspace) => (
              <li key={workspace.id} className="flex h-9 items-center gap-2 px-1 text-sm">
                <span className="flex-1">{workspace.name}</span>
                {workspace.isDefault ? (
                  defaultBadge
                ) : (
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-label={t('shell.workspaces.manageDialog.setDefaultAction', {
                      name: workspace.name,
                    })}
                    onClick={() => setDefault(workspace)}
                  >
                    {t('shell.workspaces.manageDialog.setDefault')}
                  </Button>
                )}
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label={t('shell.workspaces.manageDialog.renameAction', { name: workspace.name })}
                  onClick={() => setRenameTarget(workspace)}
                >
                  {t('shell.workspaces.manageDialog.rename')}
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  className="text-destructive"
                  aria-label={t('shell.workspaces.manageDialog.deleteAction', { name: workspace.name })}
                  onClick={() => setDeleteTarget(workspace)}
                >
                  {t('shell.workspaces.manageDialog.delete')}
                </Button>
              </li>
            ))}
            {(workspaces ?? []).length === 0 && (
              <li className="text-muted-foreground px-1 py-2 text-sm">
                {t('shell.workspaces.manageDialog.empty')}
              </li>
            )}
          </ul>
        </DialogContent>
      </Dialog>

      <SaveWorkspaceDialog
        open={renameTarget !== null}
        onOpenChange={(next) => !next && setRenameTarget(null)}
        title={t('shell.workspaces.renameDialog.title')}
        submitLabel={t('shell.workspaces.renameDialog.confirm')}
        defaultName={renameTarget?.name ?? ''}
        onSubmit={async (name) => {
          if (!renameTarget) return;
          await updateMutation.mutateAsync({ id: renameTarget.id, name });
          setRenameTarget(null);
        }}
      />

      <AlertDialog open={deleteTarget !== null} onOpenChange={(next) => !next && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {t('shell.workspaces.manageDialog.deleteConfirmTitle')}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {t('shell.workspaces.manageDialog.deleteConfirmMessage', {
                name: deleteTarget?.name ?? '',
              })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel asChild>
              <Button type="button" variant="outline">
                {t('shell.workspaces.saveDialog.cancel')}
              </Button>
            </AlertDialogCancel>
            <AlertDialogAction asChild>
              <Button type="button" variant="destructive" onClick={confirmDelete}>
                {t('shell.workspaces.manageDialog.deleteConfirm')}
              </Button>
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
