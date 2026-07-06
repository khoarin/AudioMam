import { describe, expect, it } from 'vitest';
import { defaultGroupsByRegion } from '@features/shell/panelRegistry';

/**
 * The Sprint 4 default grouping (FR-001/Q3): one tab group per region, panels in registry order, first
 * the default active tab. This asserts the *data* the dock build consumes; the live one-group-per-region
 * rendering + click-switch is verified in Playwright (panel-tabs.spec.ts).
 */
describe('defaultGroupsByRegion', () => {
  const groups = defaultGroupsByRegion();

  it('groups the left rail as folderTree/search/clipbin with folderTree first (active)', () => {
    expect(groups.left).toEqual(['folderTree', 'search', 'clipbin']);
  });

  it('groups the right rail as effects/info/segment with effects first (active)', () => {
    expect(groups.right).toEqual(['effects', 'info', 'segment']);
  });

  it('has the editor alone in the center and the mixer alone in the bottom', () => {
    expect(groups.center).toEqual(['editor']);
    expect(groups.bottom).toEqual(['mixer']);
  });

  it('covers every region key exactly once', () => {
    expect(Object.keys(groups).sort()).toEqual(['bottom', 'center', 'left', 'right']);
  });
});
