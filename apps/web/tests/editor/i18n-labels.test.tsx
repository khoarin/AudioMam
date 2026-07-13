import { describe, expect, it } from 'vitest';
import { screen } from '@testing-library/react';
import { renderWithProviders } from '../test-utils';
import { EditorApp } from '@features/editor/EditorApp';

// FR-010: mock labels render long Vietnamese (diacritics) without corruption or layout break.
describe('Editor labels — Unicode / long text', () => {
  const longVietnameseName = 'Bản tin thời sự buổi sáng — phần phỏng vấn khách mời đặc biệt';

  it('renders a long Vietnamese track name intact and truncation-guarded', () => {
    renderWithProviders(<EditorApp />);
    const name = screen.getByText(longVietnameseName);
    expect(name).toBeInTheDocument();
    // The shared component guards overflow via truncate rather than breaking the layout.
    expect(name).toHaveClass('truncate');
    expect(name).toHaveAttribute('title', longVietnameseName);
  });

  it('renders a Vietnamese clip label intact', () => {
    renderWithProviders(<EditorApp />);
    expect(screen.getByRole('button', { name: /clip phỏng vấn/i })).toBeInTheDocument();
  });
});

// Spec 030 (FR-020): every punch-surface key ships in BOTH locales — en and vi key trees must match.
describe('Punch labels — en/vi parity (spec 030)', () => {
  const keyTree = (node: unknown, prefix = ''): string[] =>
    typeof node === 'object' && node !== null
      ? Object.entries(node as Record<string, unknown>).flatMap(([k, v]) => keyTree(v, prefix ? `${prefix}.${k}` : k))
      : [prefix];

  it('editor.punch has identical keys in en and vi, and the arm-track label exists in both', async () => {
    const en = (await import('../../src/i18n/locales/en.json')).default as Record<string, never>;
    const vi = (await import('../../src/i18n/locales/vi.json')).default as Record<string, never>;
    const enPunch = (en as Record<string, Record<string, unknown>>).editor.punch;
    const viPunch = (vi as Record<string, Record<string, unknown>>).editor.punch;
    expect(enPunch).toBeDefined();
    expect(keyTree(viPunch).sort()).toEqual(keyTree(enPunch).sort());
    expect((en as Record<string, Record<string, Record<string, unknown>>>).editor.track.arm).toBeDefined();
    expect((vi as Record<string, Record<string, Record<string, unknown>>>).editor.track.arm).toBeDefined();
  });
});
