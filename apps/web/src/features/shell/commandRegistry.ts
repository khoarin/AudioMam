import type { Command, CommandId, MenuGroup, ToolbarConfig } from './types';

/**
 * The single catalog of commands (Sprint 6) the **fixed** menu bar (by group) and the **customizable**
 * toolbar (default set + available catalog) both draw from (FR-001/FR-002/FR-008/FR-010). Transport and
 * tool commands are `placeholder` (render disabled until the editor sprints — FR-010/Q4); `customizeToolbar`
 * is the menu-only `action` that opens the customize dialog. The `view` group is intentionally empty here —
 * the View menu is the reused Sprint-3 panel show/hide, folded into the menu bar (FR-009).
 */
export const COMMAND_REGISTRY: readonly Command[] = [
  // Transport + tools — placeholders, and the shipped default toolbar set (in order).
  { id: 'play', labelKey: 'shell.command.play', defaultIcon: 'play', group: 'tools', kind: 'placeholder', toolbarDefault: true, toolbarOrder: 1 },
  { id: 'stop', labelKey: 'shell.command.stop', defaultIcon: 'stop', group: 'tools', kind: 'placeholder', toolbarDefault: true, toolbarOrder: 2 },
  { id: 'record', labelKey: 'shell.command.record', defaultIcon: 'record', group: 'tools', kind: 'placeholder', toolbarDefault: true, toolbarOrder: 3 },
  { id: 'select', labelKey: 'shell.command.select', defaultIcon: 'select', group: 'tools', kind: 'placeholder', toolbarDefault: true, toolbarOrder: 4 },
  { id: 'cut', labelKey: 'shell.command.cut', defaultIcon: 'cut', group: 'tools', kind: 'placeholder', toolbarDefault: true, toolbarOrder: 5 },
  // Further catalog commands — available to add, not shown by default.
  { id: 'save', labelKey: 'shell.command.save', defaultIcon: 'save', group: 'file', kind: 'placeholder' },
  { id: 'export', labelKey: 'shell.command.export', defaultIcon: 'export', group: 'file', kind: 'placeholder' },
  { id: 'undo', labelKey: 'shell.command.undo', defaultIcon: 'undo', group: 'edit', kind: 'placeholder' },
  { id: 'redo', labelKey: 'shell.command.redo', defaultIcon: 'redo', group: 'edit', kind: 'placeholder' },
  { id: 'effectsRack', labelKey: 'shell.command.effectsRack', defaultIcon: 'effects', group: 'effects', kind: 'placeholder' },
  // Menu-only action: opens the customize dialog (not eligible for the toolbar itself).
  { id: 'customizeToolbar', labelKey: 'shell.command.customizeToolbar', defaultIcon: 'settings', group: 'tools', kind: 'action', action: 'customize-toolbar', toolbarEligible: false },
] as const;

const BY_ID = new Map<CommandId, Command>(COMMAND_REGISTRY.map((command) => [command.id, command]));

/** The command definition for an id, or `undefined` if unknown. */
export function command(id: CommandId): Command | undefined {
  return BY_ID.get(id);
}

/** Whether a raw string is a known command id (used to drop stale ids on rehydrate). */
export function isCommandId(value: string): value is CommandId {
  return BY_ID.has(value as CommandId);
}

/** Commands eligible to live on the toolbar (everything except menu-only commands). */
export function toolbarCatalog(): readonly Command[] {
  return COMMAND_REGISTRY.filter((c) => c.toolbarEligible !== false);
}

/** The shipped default toolbar configuration — the default shown set in order, no icon overrides. */
export function defaultToolbarConfig(): ToolbarConfig {
  const shown = COMMAND_REGISTRY.filter((c) => c.toolbarDefault)
    .slice()
    .sort((a, b) => (a.toolbarOrder ?? 0) - (b.toolbarOrder ?? 0))
    .map((c) => c.id);
  return { shown, iconOverrides: {} };
}

/** Toolbar-eligible commands not currently shown — the "available to add" catalog (FR-002). */
export function availableCommands(shown: readonly CommandId[]): readonly Command[] {
  const set = new Set(shown);
  return toolbarCatalog().filter((c) => !set.has(c.id));
}

/** Commands grouped under a top-level menu, in registry order (FR-008). */
export function commandsByGroup(group: MenuGroup): readonly Command[] {
  return COMMAND_REGISTRY.filter((c) => c.group === group);
}
