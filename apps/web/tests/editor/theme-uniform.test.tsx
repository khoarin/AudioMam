import { afterEach, describe, expect, it } from 'vitest';
import { renderWithProviders } from '../test-utils';
import { useThemeStore } from '@features/theme/themeStore';
import { EditorApp } from '@features/editor/EditorApp';

// SC-005 / FR-006 / FR-007: the editor defaults to dark and switches uniformly via a single
// data-theme scope wrapping the whole surface (zero stale-theme elements).
describe('Editor theme', () => {
  afterEach(() => useThemeStore.setState({ preference: undefined }));

  it('defaults to the dark editor surface when no explicit preference is set', () => {
    useThemeStore.setState({ preference: undefined });
    const { container } = renderWithProviders(<EditorApp />);
    expect(container.querySelector('[data-slot="editor-app"]')).toHaveAttribute('data-theme', 'dark');
  });

  it('switches the entire surface uniformly to light when chosen', () => {
    useThemeStore.setState({ preference: 'light' });
    const { container } = renderWithProviders(<EditorApp />);
    expect(container.querySelector('[data-slot="editor-app"]')).toHaveAttribute('data-theme', 'light');
  });

  it('honors an explicit dark preference', () => {
    useThemeStore.setState({ preference: 'dark' });
    const { container } = renderWithProviders(<EditorApp />);
    expect(container.querySelector('[data-slot="editor-app"]')).toHaveAttribute('data-theme', 'dark');
  });
});
