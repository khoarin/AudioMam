import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

/**
 * Contract C7 / FR-003 / FR-011 / SC-002. Guards that the bespoke dock-internal override layer stays
 * removed: the dock host carries no geometry constraints, no drag-veto guards, and no locking; and the
 * deleted modules do not reappear. A static source assertion keeps the cleanup from regressing.
 */
const shellDir = resolve(process.cwd(), 'src/features/shell');
const workspaceDock = readFileSync(resolve(shellDir, 'WorkspaceDock.tsx'), 'utf8');

describe('native dock — no bespoke override layer (FR-003/C7)', () => {
  it('WorkspaceDock has no constraints, drag guards, or locking', () => {
    for (const banned of [
      'setConstraints',
      'onWillShowOverlay',
      'onWillDragPanel',
      'onWillDragGroup',
      'onWillDrop',
      'locked',
    ]) {
      expect(workspaceDock).not.toContain(banned);
    }
  });

  it('the deleted bespoke modules are gone', () => {
    for (const file of [
      'dockDrag.ts',
      'DockTabs.tsx',
      'PanelActionsMenu.tsx',
      'PanelMoveMenu.tsx',
      'RegionCollapseControl.tsx',
      'AutoHideRail.tsx',
      'PeekOverlay.tsx',
      'autoHideStore.ts',
      'floatPanel.ts',
      'DockRegion.tsx',
    ]) {
      expect(existsSync(resolve(shellDir, file))).toBe(false);
    }
  });
});
