import { describe, expect, it } from 'vitest';
import { renderWithProviders } from '../test-utils';
import { EditorApp } from '@features/editor/EditorApp';

// SC-002 / SC-008: the editor surface is composed from shared components + editor-ready tokens, with
// no ad-hoc color literals (inline styles carry only layout values like position/size).
describe('Editor surface — shared components & tokens', () => {
  it('uses no ad-hoc color literals in inline styles', () => {
    const { container } = renderWithProviders(<EditorApp />);
    for (const el of container.querySelectorAll('[style]')) {
      const style = el.getAttribute('style') ?? '';
      expect(style).not.toMatch(/#[0-9a-f]{3,8}/i);
      expect(style).not.toMatch(/oklch\(/i);
      expect(style).not.toMatch(/\brgba?\(/i);
      expect(style).not.toMatch(/\bhsla?\(/i);
    }
  });

  it('resolves editor surfaces, track/clip palette and meters to editor-ready tokens', () => {
    const { container } = renderWithProviders(<EditorApp />);
    expect(container.querySelector('[data-slot="editor-app"]')?.className).toMatch(/bg-editor-surface-1/);
    expect(container.querySelector('[data-slot="track-lane"]')?.className).toMatch(/bg-track/);
    expect(container.querySelector('.bg-clip')).toBeTruthy();
    expect(container.querySelector('.bg-clip-selected')).toBeTruthy();
    expect(container.querySelector('.bg-meter-low')).toBeTruthy();
  });
});
