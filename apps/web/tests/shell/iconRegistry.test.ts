import { describe, expect, it } from 'vitest';
import { ICON_REGISTRY, iconDefinition, isIconId, resolveIcon } from '@features/shell/iconRegistry';
import type { IconId } from '@features/shell/types';

/**
 * Built-in icon set (Sprint 6, FR-006/Q1). The set is the only source for icon replacement (no custom
 * upload); ids are stable + serializable, and resolution falls back so a stale override never breaks.
 */
describe('iconRegistry', () => {
  it('has unique ids, a component, and a shell.icon.* label for each entry', () => {
    const ids = ICON_REGISTRY.map((i) => i.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const icon of ICON_REGISTRY) {
      // lucide-react icons are forwardRef components (typeof 'object'); just assert it's renderable.
      expect(icon.component).toBeTruthy();
      expect(icon.labelKey).toMatch(/^shell\.icon\./);
    }
  });

  it('isIconId accepts known ids and rejects unknown ones', () => {
    expect(isIconId('star')).toBe(true);
    expect(isIconId('not-an-icon')).toBe(false);
  });

  it('resolveIcon returns the chosen icon, else the fallback for an unknown override', () => {
    expect(resolveIcon('star', 'play')).toBe(iconDefinition('star')!.component);
    expect(resolveIcon(undefined, 'play')).toBe(iconDefinition('play')!.component);
    // An unknown id (e.g. a stale override) falls back to the command default, never undefined.
    expect(resolveIcon('was-removed' as IconId, 'cut')).toBe(iconDefinition('cut')!.component);
  });
});
