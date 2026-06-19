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
