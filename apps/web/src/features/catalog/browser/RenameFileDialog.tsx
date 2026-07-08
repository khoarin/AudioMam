import { useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { ApiError } from '@lib/apiClient';
import type { FileEntry } from '@lib/apiClient';
import { errorCodeToI18nKey } from '@lib/errors';
import { Button } from '@components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@components/ui/dialog';
import { Input } from '@components/ui/input';
import { Label } from '@components/ui/label';
import { useRenameFile } from '../api';

const schema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'catalog.browser.renameFile.nameRequired')
    .max(255, 'catalog.browser.renameFile.nameTooLong'),
});

type FormValues = z.infer<typeof schema>;

/**
 * Rename a file's unique name (Sprint 10 US1, FR-001/FR-002). The title is deliberately absent —
 * it gets its editor with the Sprint 11 AM form (clarification). Server rejections (duplicate
 * shown-name, access) surface inline via their stable codes.
 */
export function RenameFileDialog({
  file,
  open,
  onOpenChange,
}: {
  file: FileEntry;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t } = useTranslation();
  const rename = useRenameFile();
  const form = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: { name: file.name },
  });

  // Re-prefill when the dialog (re)opens for a possibly different file.
  useEffect(() => {
    if (open) form.reset({ name: file.name });
  }, [open, file.name, form]);

  const submit = (values: FormValues) =>
    rename.mutate(
      { id: file.id, name: values.name },
      {
        onSuccess: () => {
          toast.success(t('catalog.browser.renameFile.renamed'));
          onOpenChange(false);
        },
        onError: (error) => {
          const code = error instanceof ApiError ? error.problem.code : undefined;
          form.setError('name', { message: errorCodeToI18nKey(code) });
        },
      },
    );

  const nameError = form.formState.errors.name?.message;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('catalog.browser.renameFile.title')}</DialogTitle>
          <DialogDescription>{t('catalog.browser.renameFile.description')}</DialogDescription>
        </DialogHeader>
        <form onSubmit={form.handleSubmit(submit)} className="flex flex-col gap-4" noValidate>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="rename-file-name">{t('catalog.browser.renameFile.nameLabel')}</Label>
            <Input
              id="rename-file-name"
              aria-invalid={!!nameError}
              aria-describedby={nameError ? 'rename-file-name-error' : undefined}
              {...form.register('name')}
            />
            {nameError && (
              <p id="rename-file-name-error" role="alert" className="text-destructive text-sm">
                {t(nameError)}
              </p>
            )}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              {t('catalog.browser.renameFile.cancel')}
            </Button>
            <Button type="submit" disabled={rename.isPending}>
              {t('catalog.browser.renameFile.confirm')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
