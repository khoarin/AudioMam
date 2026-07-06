import { useTranslation } from 'react-i18next';
import { Button } from '@components/ui/button';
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

interface UnsavedChangesDialogProps {
  open: boolean;
  /** The active workspace's display name (the one holding the unsaved changes). */
  workspaceName: string;
  onSave: () => void;
  onDiscard: () => void;
  onCancel: () => void;
}

/**
 * The Save / Discard / Cancel switch guard (FR-005): shown only when the live arrangement deviates
 * from the active workspace's saved snapshot. Save updates the previous workspace then switches
 * (routed to Save-as by the caller when the built-in default is active — U1/FR-006); Discard
 * switches without saving; Cancel stays put. Focus-trapped `alertdialog` (§VI).
 */
export function UnsavedChangesDialog({
  open,
  workspaceName,
  onSave,
  onDiscard,
  onCancel,
}: UnsavedChangesDialogProps) {
  const { t } = useTranslation();

  return (
    <AlertDialog open={open} onOpenChange={(next) => !next && onCancel()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{t('shell.workspaces.unsavedDialog.title')}</AlertDialogTitle>
          <AlertDialogDescription>
            {t('shell.workspaces.unsavedDialog.message', { name: workspaceName })}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel asChild>
            <Button type="button" variant="outline">
              {t('shell.workspaces.unsavedDialog.cancel')}
            </Button>
          </AlertDialogCancel>
          <AlertDialogAction asChild>
            <Button type="button" variant="outline" onClick={onDiscard}>
              {t('shell.workspaces.unsavedDialog.discard')}
            </Button>
          </AlertDialogAction>
          <AlertDialogAction asChild>
            <Button type="button" onClick={onSave}>
              {t('shell.workspaces.unsavedDialog.save')}
            </Button>
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
