import { useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useTranslation } from 'react-i18next';
import { z } from 'zod';
import { ApiError } from '@lib/apiClient';
import { errorCodeToI18nKey } from '@lib/errors';
import { Button } from '@components/ui/button';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@components/ui/dialog';
import { Field } from '@components/Field';

/** Mirrors WorkspaceName (1–60 chars after trim, any Unicode); messages are i18n keys (§XIV). */
const workspaceNameSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'shell.workspaces.errors.invalid_name')
    .max(60, 'shell.workspaces.errors.invalid_name'),
});

type WorkspaceNameValues = z.infer<typeof workspaceNameSchema>;

interface SaveWorkspaceDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  submitLabel: string;
  defaultName?: string;
  /** Resolves on success (dialog closes); rejects with an ApiError whose code maps to a field error. */
  onSubmit: (name: string) => Promise<void>;
}

/**
 * The save-as / rename name form (RHF + Zod, §XIV). Server failures (duplicate name, cap, …)
 * surface as stable problem codes mapped to a localized, accessible field error — the dialog stays
 * open and nothing is applied on failure (FR-012).
 */
export function SaveWorkspaceDialog({
  open,
  onOpenChange,
  title,
  submitLabel,
  defaultName = '',
  onSubmit,
}: SaveWorkspaceDialogProps) {
  const { t } = useTranslation();
  const {
    register,
    handleSubmit,
    setError,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<WorkspaceNameValues>({
    resolver: zodResolver(workspaceNameSchema),
    defaultValues: { name: defaultName },
  });

  useEffect(() => {
    if (open) reset({ name: defaultName });
  }, [open, defaultName, reset]);

  const submit = handleSubmit(async ({ name }) => {
    try {
      await onSubmit(name.trim());
      onOpenChange(false);
    } catch (error) {
      const code = error instanceof ApiError ? error.problem.code : undefined;
      setError('name', { message: errorCodeToI18nKey(code) });
    }
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        <form onSubmit={(event) => void submit(event)} className="flex flex-col gap-3" noValidate>
          <Field
            label={t('shell.workspaces.saveDialog.nameLabel')}
            error={errors.name && t(errors.name.message!)}
            {...register('name')}
          />
          <DialogFooter>
            <DialogClose asChild>
              <Button type="button" variant="outline">
                {t('shell.workspaces.saveDialog.cancel')}
              </Button>
            </DialogClose>
            <Button type="submit" disabled={isSubmitting}>
              {submitLabel}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
