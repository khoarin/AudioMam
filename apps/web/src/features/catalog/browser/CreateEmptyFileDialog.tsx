import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useTranslation } from 'react-i18next';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { ApiError, createFileEntry } from '@lib/apiClient';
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
import { catalogKeys } from '../api';

const schema = z.object({
  name: z.string().trim().min(1, 'catalog.browser.newFile.nameRequired').max(255, 'catalog.browser.newFile.nameTooLong'),
  title: z.string().trim().max(255).optional(),
});

type FormValues = z.infer<typeof schema>;

/**
 * Named empty file (Sprint 9 US4, FR-017): creates a media-less catalog entry via the Sprint 8
 * endpoint as the reserved destination for the S19 recording flow. Explicit names keep the
 * strict duplicate rejection (clarification) — server codes surface inline.
 */
export function CreateEmptyFileDialog({
  open,
  onOpenChange,
  folderId,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  folderId: string;
}) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const form = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: { name: '', title: '' },
  });

  const create = useMutation({
    mutationFn: (values: FormValues) =>
      createFileEntry({ folderId, name: values.name, title: values.title || null }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: catalogKeys.contents(folderId) });
      toast.success(t('catalog.browser.newFile.created'));
      form.reset();
      onOpenChange(false);
    },
    onError: (error) => {
      const code = error instanceof ApiError ? error.problem.code : undefined;
      form.setError('name', { message: errorCodeToI18nKey(code) });
    },
  });

  const nameError = form.formState.errors.name?.message;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('catalog.browser.newFile.title')}</DialogTitle>
          <DialogDescription>{t('catalog.browser.newFile.description')}</DialogDescription>
        </DialogHeader>
        <form
          onSubmit={form.handleSubmit((values) => create.mutate(values))}
          className="flex flex-col gap-4"
          noValidate
        >
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="empty-file-name">{t('catalog.browser.newFile.nameLabel')}</Label>
            <Input
              id="empty-file-name"
              aria-invalid={!!nameError}
              aria-describedby={nameError ? 'empty-file-name-error' : undefined}
              {...form.register('name')}
            />
            {nameError && (
              <p id="empty-file-name-error" role="alert" className="text-destructive text-sm">
                {t(nameError)}
              </p>
            )}
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="empty-file-title">{t('catalog.browser.newFile.titleLabel')}</Label>
            <Input id="empty-file-title" {...form.register('title')} />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              {t('catalog.browser.newFile.cancel')}
            </Button>
            <Button type="submit" disabled={create.isPending}>
              {t('catalog.browser.newFile.create')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
