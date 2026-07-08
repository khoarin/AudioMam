import { describe, expect, it, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { I18nextProvider } from 'react-i18next';
import i18n from '@i18n';
import { KeywordsInput } from '@features/catalog/info/KeywordsInput';

/**
 * Sprint 11 T013 (US1) — the keywords tag input (feature 018 FR-002, clarified: discrete terms):
 * add/remove individual tags, duplicate refusal on the normalized key (case-insensitive,
 * diacritic-exact). Written RED before the component exists (Principle VIII).
 */

function Harness({ initial = [] as string[] }) {
  const [value, setValue] = useState<string[]>(initial);
  return (
    <I18nextProvider i18n={i18n}>
      <KeywordsInput value={value} onChange={setValue} />
    </I18nextProvider>
  );
}

describe('KeywordsInput', () => {
  beforeEach(() => i18n.changeLanguage('en'));

  it('adds a keyword with Enter and shows it as a removable tag', async () => {
    const user = userEvent.setup();
    render(<Harness />);

    await user.type(screen.getByRole('textbox', { name: /keyword/i }), 'thời sự{Enter}');

    expect(screen.getByText('thời sự')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /remove thời sự/i })).toBeInTheDocument();
  });

  it('removes a keyword via its tag button', async () => {
    const user = userEvent.setup();
    render(<Harness initial={['thời sự', 'sáng']} />);

    await user.click(screen.getByRole('button', { name: /remove sáng/i }));

    expect(screen.queryByText('sáng')).not.toBeInTheDocument();
    expect(screen.getByText('thời sự')).toBeInTheDocument();
  });

  it('refuses a duplicate that differs only by case, keeping diacritics distinct', async () => {
    const user = userEvent.setup();
    render(<Harness initial={['thời sự']} />);
    const input = screen.getByRole('textbox', { name: /keyword/i });

    await user.type(input, 'Thời Sự{Enter}');
    expect(screen.getByText(/already added/i)).toBeInTheDocument();
    expect(screen.getAllByRole('listitem')).toHaveLength(1);

    // A diacritic-different term is a different keyword (the catalog key convention).
    await user.clear(input);
    await user.type(input, 'thoi su{Enter}');
    expect(screen.getByText('thoi su')).toBeInTheDocument();
  });
});
