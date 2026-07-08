import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { X } from 'lucide-react';
import { Button } from '@components/ui/button';
import { Input } from '@components/ui/input';

/** The catalog's normalized comparison key (case-insensitive, NFC) — mirrors the server rule. */
const keyOf = (term: string) => term.trim().normalize('NFC').toLowerCase();

/**
 * Discrete keyword tags for the AM form (feature 018 FR-002, clarified: a list of terms, not
 * free text). Terms are added with Enter and removed per tag; a duplicate on the normalized key
 * (case-insensitive, diacritic-exact — the server's rule) is refused inline before it ever
 * reaches the API.
 */
export function KeywordsInput({
  value,
  onChange,
  disabled,
}: {
  value: string[];
  onChange: (keywords: string[]) => void;
  disabled?: boolean;
}) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState('');
  const [duplicate, setDuplicate] = useState<string | null>(null);

  const add = () => {
    const term = draft.trim().normalize('NFC');
    if (!term || term.length > 100) return;
    if (value.some((existing) => keyOf(existing) === keyOf(term))) {
      setDuplicate(term);
      return;
    }
    onChange([...value, term]);
    setDraft('');
    setDuplicate(null);
  };

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex gap-1.5">
        <Input
          aria-label={t('catalog.info.keywords.inputLabel')}
          placeholder={t('catalog.info.keywords.placeholder')}
          value={draft}
          disabled={disabled}
          maxLength={100}
          onChange={(event) => {
            setDraft(event.target.value);
            setDuplicate(null);
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              add();
            }
          }}
        />
        <Button type="button" variant="outline" size="sm" disabled={disabled} onClick={add}>
          {t('catalog.info.keywords.add')}
        </Button>
      </div>
      {duplicate !== null && (
        <p role="alert" className="text-destructive text-xs">
          {t('catalog.info.keywords.duplicate', { term: duplicate })}
        </p>
      )}
      {value.length > 0 && (
        <ul className="flex flex-wrap gap-1" aria-label={t('catalog.info.keywords.listLabel')}>
          {value.map((keyword) => (
            <li
              key={keyOf(keyword)}
              className="bg-muted text-muted-foreground inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-xs"
            >
              {keyword}
              {!disabled && (
                <button
                  type="button"
                  aria-label={t('catalog.info.keywords.remove', { term: keyword })}
                  className="hover:text-foreground"
                  onClick={() => onChange(value.filter((candidate) => candidate !== keyword))}
                >
                  <X aria-hidden className="size-3" />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
