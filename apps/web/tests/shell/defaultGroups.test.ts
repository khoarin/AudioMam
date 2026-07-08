import { describe, expect, it } from 'vitest';
import { defaultGroupsByRegion } from '@features/shell/panelRegistry';

/**
 * The Sprint 4 default grouping (FR-001/Q3): one tab group per region, panels in registry order, first
 * the default active tab. This asserts the *data* the dock build consumes; the live one-group-per-region
 * rendering + click-switch is verified in Playwright (panel-tabs.spec.ts).
 */
describe('defaultGroupsByRegion', () => {
  const groups = defaultGroupsByRegion();

  it('groups the left rail as folderTree/clipbin with folderTree first (active)', () => {
    expect(groups.left).toEqual(['folderTree', 'clipbin']);
  });

  it('groups the right rail as effects/info/segment with effects first (active)', () => {
    expect(groups.right).toEqual(['effects', 'info', 'segment']);
  });

  it('tabs browser before editor in the center and keeps the mixer alone in the bottom', () => {
    // Sprint 9 (spec 015 US1): the File browser joins the center group ahead of the editor.
    expect(groups.center).toEqual(['browser', 'editor']);
    expect(groups.bottom).toEqual(['mixer']);
  });

  it('covers every region key exactly once', () => {
    expect(Object.keys(groups).sort()).toEqual(['bottom', 'center', 'left', 'right']);
  });
});
