import { type FormEvent, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { SEGMENT_NAME_MAX } from './engine/edlModel';

export interface SegmentRenameFieldProps {
  /** Current label of the single segment being renamed. */
  value: string;
  onRename: (name: string) => void;
}

/**
 * Single-segment rename input (Sprint 18, US5, FR-015). Rename is a single-segment action (one name
 * per segment); the value is clamped to the envelope-v4 max length. Empty is allowed (the block falls
 * back to a default display).
 */
export function SegmentRenameField({ value, onRename }: Readonly<SegmentRenameFieldProps>) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState(value);

  const submit = (event: FormEvent): void => {
    event.preventDefault();
    onRename(draft.slice(0, SEGMENT_NAME_MAX));
  };

  return (
    <form onSubmit={submit} className="flex items-center gap-1">
      <label className="sr-only" htmlFor="segment-rename">
        {t('editor.segment.nameLabel')}
      </label>
      <input
        id="segment-rename"
        type="text"
        maxLength={SEGMENT_NAME_MAX}
        value={draft}
        placeholder={t('editor.segment.namePlaceholder')}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => onRename(draft.slice(0, SEGMENT_NAME_MAX))}
        className="border-border bg-background h-7 rounded-md border px-2 text-xs"
      />
    </form>
  );
}
