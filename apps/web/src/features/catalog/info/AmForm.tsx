import { useMemo } from 'react';
import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { ApiError } from '@lib/apiClient';
import type { CategoryNode, FileEntry } from '@lib/apiClient';
import { errorCodeToI18nKey } from '@lib/errors';
import { Button } from '@components/ui/button';
import { Input } from '@components/ui/input';
import { Label } from '@components/ui/label';
import { useCategories, useGroups, useLanguages, useUpdateFileMetadata } from '../api';
import { KeywordsInput } from './KeywordsInput';
import { StatusSelect } from './StatusSelect';

/** ISO (UTC) → the value a datetime-local input wants, in the user's local time. */
function toLocalInputValue(iso: string | null | undefined): string {
  if (!iso) return '';
  const date = new Date(iso);
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
}

/** Flatten the category tree for a single pick-list, indenting children by depth. */
function flattenCategories(nodes: CategoryNode[], depth = 0): { id: string; label: string }[] {
  return nodes.flatMap((node) => [
    { id: node.id, label: `${'  '.repeat(depth)}${node.name}` },
    ...flattenCategories(node.children, depth + 1),
  ]);
}

const selectClass =
  'border-input bg-transparent h-8 w-full rounded-md border px-2 text-sm shadow-xs outline-none ' +
  'focus-visible:ring-2 focus-visible:ring-ring/50 disabled:opacity-50';

/**
 * The AM form (feature 018 US1): the file's full descriptive record in the Info panel. Name,
 * owner, and the technical media block are read-only (the name is 017 Rename's job); everything
 * else saves as one whole-form PATCH — the server diffs and writes one history entry per
 * effective save. Under single-account auth every user is the owner, so the form is always
 * editable; a server 403 stays the enforcement and surfaces as an error (017 precedent).
 */
export function AmForm({ file }: { file: FileEntry }) {
  const { t } = useTranslation();
  const languages = useLanguages();
  const categories = useCategories();
  const groups = useGroups();
  const save = useUpdateFileMetadata();

  const schema = useMemo(
    () =>
      z.object({
        title: z.string().trim().max(255, t('catalog.info.validation.maxLength', { max: 255 })),
        groupId: z.string().min(1),
        categoryId: z.string().min(1),
        description: z.string().trim().max(2000, t('catalog.info.validation.maxLength', { max: 2000 })),
        author: z.string().trim().max(200, t('catalog.info.validation.maxLength', { max: 200 })),
        editor: z.string().trim().max(200, t('catalog.info.validation.maxLength', { max: 200 })),
        source: z.string().trim().max(200, t('catalog.info.validation.maxLength', { max: 200 })),
        languageId: z.string(),
        airAt: z.string(),
        keywords: z.array(z.string().trim().min(1).max(100)),
      }),
    [t],
  );
  type FormValues = z.infer<typeof schema>;

  const form = useForm<FormValues>({
    resolver: zodResolver(schema),
    values: {
      title: file.title ?? '',
      groupId: file.groupId,
      categoryId: file.categoryId,
      description: file.description ?? '',
      author: file.author ?? '',
      editor: file.editor ?? '',
      source: file.source ?? '',
      languageId: file.languageId ?? '',
      airAt: toLocalInputValue(file.airAt),
      keywords: file.keywords ?? [],
    },
  });

  const onSubmit = form.handleSubmit(async (values) => {
    try {
      await save.mutateAsync({
        id: file.id,
        title: values.title || null,
        groupId: values.groupId,
        categoryId: values.categoryId,
        description: values.description || null,
        author: values.author || null,
        editor: values.editor || null,
        source: values.source || null,
        languageId: values.languageId || null,
        airAt: values.airAt ? new Date(values.airAt).toISOString() : null,
        keywords: values.keywords,
      });
      toast.success(t('catalog.info.saved'));
    } catch (error) {
      const code = error instanceof ApiError ? error.problem.code : undefined;
      toast.error(t(errorCodeToI18nKey(code)));
    }
  });

  const textField = (
    name: 'title' | 'description' | 'author' | 'editor' | 'source',
  ) => {
    const error = form.formState.errors[name]?.message;
    return (
      <div className="flex flex-col gap-1">
        <Label htmlFor={`am-${name}`}>{t(`catalog.info.fields.${name}`)}</Label>
        <Input id={`am-${name}`} {...form.register(name)} aria-invalid={Boolean(error)} />
        {error && (
          <p role="alert" className="text-destructive text-xs">
            {error}
          </p>
        )}
      </div>
    );
  };

  return (
    <form
      onSubmit={(event) => void onSubmit(event)}
      className="flex h-full min-h-0 flex-col gap-2 overflow-y-auto p-2 text-sm"
      aria-label={t('catalog.info.formLabel')}
    >
      {/* Read-only identity: the unique name is edited via Rename (017), never here. */}
      <div className="flex flex-col gap-0.5">
        <span className="text-muted-foreground text-xs">{t('catalog.info.fields.name')}</span>
        <span className="font-medium">{file.name}</span>
      </div>

      {textField('title')}
      {textField('description')}
      {textField('author')}
      {textField('editor')}
      {textField('source')}

      <div className="flex flex-col gap-1">
        <Label htmlFor="am-group">{t('catalog.info.fields.group')}</Label>
        <select id="am-group" className={selectClass} {...form.register('groupId')}>
          {(groups.data ?? []).map((group) => (
            <option key={group.id} value={group.id}>
              {group.name}
            </option>
          ))}
        </select>
      </div>

      <div className="flex flex-col gap-1">
        <Label htmlFor="am-category">{t('catalog.info.fields.category')}</Label>
        <select id="am-category" className={selectClass} {...form.register('categoryId')}>
          {flattenCategories(categories.data ?? []).map((node) => (
            <option key={node.id} value={node.id}>
              {node.label}
            </option>
          ))}
        </select>
      </div>

      {/* Status is workflow — changes post immediately with their own audit entry (US2). */}
      <StatusSelect file={file} />

      <div className="flex flex-col gap-1">
        <Label htmlFor="am-language">{t('catalog.info.fields.language')}</Label>
        <select id="am-language" className={selectClass} {...form.register('languageId')}>
          <option value="">{t('catalog.info.fields.languageNone')}</option>
          {(languages.data ?? []).map((language) => (
            <option key={language.id} value={language.id}>
              {language.name}
            </option>
          ))}
        </select>
      </div>

      <div className="flex flex-col gap-1">
        <Label htmlFor="am-airAt">{t('catalog.info.fields.airAt')}</Label>
        <Input id="am-airAt" type="datetime-local" {...form.register('airAt')} />
      </div>

      <div className="flex flex-col gap-1">
        <Label>{t('catalog.info.fields.keywords')}</Label>
        <Controller
          control={form.control}
          name="keywords"
          render={({ field }) => <KeywordsInput value={field.value} onChange={field.onChange} />}
        />
      </div>

      {/* Read-only technical block (Sprint 9 media properties). */}
      <div className="flex flex-col gap-0.5">
        <span className="text-muted-foreground text-xs">{t('catalog.info.technical.heading')}</span>
        {file.media ? (
          <dl className="grid grid-cols-2 gap-x-2 gap-y-0.5 text-xs">
            <dt className="text-muted-foreground">{t('catalog.info.technical.format')}</dt>
            <dd>{file.media.format}</dd>
            <dt className="text-muted-foreground">{t('catalog.info.technical.duration')}</dt>
            <dd>{(file.media.durationMs / 1000).toFixed(1)} s</dd>
            <dt className="text-muted-foreground">{t('catalog.info.technical.sampleRate')}</dt>
            <dd>{file.media.sampleRateHz} Hz</dd>
            <dt className="text-muted-foreground">{t('catalog.info.technical.channels')}</dt>
            <dd>{file.media.channels}</dd>
          </dl>
        ) : (
          <span className="text-muted-foreground text-xs">{t('catalog.info.technical.empty')}</span>
        )}
      </div>

      <div className="mt-auto flex justify-end pt-1">
        <Button type="submit" size="sm" disabled={!form.formState.isDirty || save.isPending}>
          {t('catalog.info.save')}
        </Button>
      </div>
    </form>
  );
}
