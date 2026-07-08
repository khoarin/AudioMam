import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Check, Pencil, X } from 'lucide-react';
import { Input } from '@components/ui/input';
import type { SearchDefinitionPayload, SearchProfile } from '@lib/apiClient';
import { useDeleteProfile, useRenameProfile, useSaveProfile, useSearchProfiles } from '../api';

/**
 * Save the current search as a named profile and reuse it (Sprint 14, feature 022 FR-013/FR-014).
 * Content-only panel — the {@link SearchDialog} toolbar owns the open/close toggle and mounts this
 * when the Profiles tab is active. Saving under an existing name upserts server-side; applying restores
 * the definition into the popup transiently over the standing view preference.
 */
export function SearchProfilesMenu({
  current,
  onApply,
}: {
  current: SearchDefinitionPayload;
  onApply: (definition: SearchDefinitionPayload) => void;
}) {
  const { t } = useTranslation();
  const [name, setName] = useState('');
  const [editingId, setEditingId] = useState<string>();
  const [editName, setEditName] = useState('');

  const profiles = useSearchProfiles();
  const save = useSaveProfile();
  const remove = useDeleteProfile();
  const rename = useRenameProfile();

  const submitSave = (event: React.FormEvent) => {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    save.mutate({ name: trimmed, definition: current });
    setName('');
  };

  const startRename = (profile: SearchProfile) => {
    setEditingId(profile.id);
    setEditName(profile.name);
  };

  const submitRename = (event: React.FormEvent) => {
    event.preventDefault();
    const trimmed = editName.trim();
    if (editingId && trimmed) rename.mutate({ id: editingId, name: trimmed });
    setEditingId(undefined);
  };

  return (
    <section aria-label={t('catalog.search.profiles.menu')} className="grid gap-2.5">
      <form onSubmit={submitSave} className="flex items-center gap-2">
        <Input
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder={t('catalog.search.profiles.namePlaceholder')}
          aria-label={t('catalog.search.profiles.newName')}
          className="h-9"
        />
        <button
          type="submit"
          className="bg-primary text-primary-foreground hover:bg-primary/90 h-9 rounded-md px-3 text-sm font-medium whitespace-nowrap"
        >
          {t('catalog.search.profiles.save')}
        </button>
      </form>

      {profiles.data && profiles.data.length > 0 ? (
        <ul className="grid gap-0.5">
          {profiles.data.map((profile) => (
            <li key={profile.id} className="group hover:bg-accent flex items-center gap-1 rounded-md px-1">
              {editingId === profile.id ? (
                <form onSubmit={submitRename} className="flex flex-1 items-center gap-1 py-1">
                  <Input
                    value={editName}
                    onChange={(event) => setEditName(event.target.value)}
                    aria-label={t('catalog.search.profiles.renameLabel', { name: profile.name })}
                    className="h-8"
                  />
                  <button
                    type="submit"
                    aria-label={t('catalog.search.profiles.confirmRename')}
                    className="text-muted-foreground hover:text-foreground p-1"
                  >
                    <Check aria-hidden className="size-4" />
                  </button>
                </form>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => onApply(profile.definition)}
                    className="flex-1 rounded px-2 py-1.5 text-left text-sm"
                  >
                    {profile.name}
                  </button>
                  <button
                    type="button"
                    onClick={() => startRename(profile)}
                    aria-label={t('catalog.search.profiles.rename', { name: profile.name })}
                    className="text-muted-foreground hover:text-foreground p-1 opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
                  >
                    <Pencil aria-hidden className="size-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => remove.mutate(profile.id)}
                    aria-label={t('catalog.search.profiles.delete', { name: profile.name })}
                    className="text-muted-foreground hover:text-destructive p-1 opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
                  >
                    <X aria-hidden className="size-3.5" />
                  </button>
                </>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-muted-foreground py-1 text-xs">{t('catalog.search.profiles.empty')}</p>
      )}
    </section>
  );
}
