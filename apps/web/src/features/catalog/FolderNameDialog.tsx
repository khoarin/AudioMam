import { useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useTranslation } from 'react-i18next';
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
import { Field } from '@components/Field';
import { folderNameSchema, type FolderNameValues } from './catalogSchemas';

interface FolderNameDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  submitLabel: string;
  defaultName?: string;
  /** Resolves on success (dialog closes); rejects with an ApiError whose code maps to a field error. */
  onSubmit: (name: string) => Promise<void>;
}

/** Shared create/rename folder form (RHF + Zod, §XIV). Server failures surface from the mutation as
 *  stable error codes mapped to a localized field error — no false-positive change on failure (FR-010). */
export function FolderNameDialog({
  open,
  onOpenChange,
  title,
  description,
  submitLabel,
  defaultName = '',
  onSubmit,
}: FolderNameDialogProps) {
  const { t } = useTranslation();
  const {
    register,
    handleSubmit,
    setError,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<FolderNameValues>({
    resolver: zodResolver(folderNameSchema),
    defaultValues: { name: defaultName },
  });

  useEffect(() => {
    if (open) reset({ name: defaultName });
  }, [open, defaultName, reset]);

  const submit = handleSubmit(async ({ name }) => {
    try {
      await onSubmit(name);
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
          {description && <DialogDescription>{description}</DialogDescription>}
        </DialogHeader>
        <form onSubmit={submit} className="flex flex-col gap-3" noValidate>
          <Field
            label={t('catalog.nameLabel')}
            error={errors.name && t(errors.name.message!)}
            {...register('name')}
          />
          <DialogFooter>
            <DialogClose asChild>
              <Button type="button" variant="outline">
                {t('catalog.cancel')}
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
