import { describe, expect, it } from 'vitest';
import {
  COMMAND_REGISTRY,
  availableCommands,
  commandsByGroup,
  defaultToolbarConfig,
  isCommandId,
  toolbarCatalog,
} from '@features/shell/commandRegistry';
import { isIconId } from '@features/shell/iconRegistry';

/**
 * Command catalog (Sprint 6, FR-001/FR-002/FR-008/FR-010). One source for the fixed menu bar (by group)
 * and the customizable toolbar (default set + available catalog). Placeholders carry no action; the only
 * action command is the menu-only Customize.
 */
describe('commandRegistry', () => {
  it('has unique ids, shell.command.* labels, and a defaultIcon in the built-in set', () => {
    const ids = COMMAND_REGISTRY.map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const c of COMMAND_REGISTRY) {
      expect(c.labelKey).toMatch(/^shell\.command\./);
      expect(isIconId(c.defaultIcon)).toBe(true);
    }
  });

  it('action commands declare an action; placeholders do not (FR-010)', () => {
    for (const c of COMMAND_REGISTRY) {
      if (c.kind === 'action') expect(c.action).toBeDefined();
      else expect(c.action).toBeUndefined();
    }
  });

  it('seeds the default toolbar from toolbarDefault in toolbarOrder', () => {
    const { shown, iconOverrides } = defaultToolbarConfig();
    expect(shown).toEqual(['play', 'stop', 'record', 'select', 'cut']);
    expect(iconOverrides).toEqual({});
  });

  it('availableCommands excludes shown and the menu-only Customize command (FR-002)', () => {
    const available = availableCommands(['play', 'stop']).map((c) => c.id);
    expect(available).not.toContain('play');
    expect(available).toContain('save');
    // Customize is not toolbar-eligible, so it never appears in the toolbar catalog.
    expect(toolbarCatalog().map((c) => c.id)).not.toContain('customizeToolbar');
    expect(available).not.toContain('customizeToolbar');
  });

  it('groups commands by menu; the Customize action lives under tools (FR-008)', () => {
    expect(commandsByGroup('tools').map((c) => c.id)).toContain('customizeToolbar');
    expect(commandsByGroup('file').map((c) => c.id)).toEqual(['save', 'export']);
    expect(commandsByGroup('view')).toHaveLength(0); // View menu is the folded-in panel show/hide
  });

  it('isCommandId guards rehydrated ids', () => {
    expect(isCommandId('play')).toBe(true);
    expect(isCommandId('removed-command')).toBe(false);
  });
});
