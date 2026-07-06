import { describe, expect, it } from 'vitest';
import type { DockviewApi } from 'dockview-react';
import {
  SNAPSHOT_VERSION,
  SnapshotApplyError,
  captureSnapshot,
  snapshotsEqual,
  applySnapshot,
} from '@features/shell/workspaces/snapshot';
import type { WorkspaceSnapshotEnvelope } from '@lib/apiClient';

/** A minimal fake DockviewApi: toJSON returns the given layout; fromJSON records what it was given. */
function fakeApi(layout: Record<string, unknown>) {
  const calls: Record<string, unknown>[] = [];
  const api = {
    toJSON: () => layout,
    fromJSON: (data: Record<string, unknown>) => calls.push(data),
    clear: () => {},
  } as unknown as DockviewApi;
  return { api, calls };
}

const TOOLBAR = { shown: ['transport.play'], iconOverrides: { 'transport.play': 'zap' } };

function gridWith(views: string[]) {
  return {
    root: { type: 'branch', data: [{ type: 'leaf', data: { views, activeView: views[0], id: '1' } }] },
    width: 800,
    height: 600,
    orientation: 'HORIZONTAL',
  };
}

function baseLayout(panelIds: string[]): Record<string, unknown> {
  return {
    grid: gridWith(panelIds),
    panels: Object.fromEntries(
      panelIds.map((id) => [
        id,
        { id, contentComponent: 'dockPanel', params: { panelId: id, titleKey: `k.${id}` }, title: id },
      ]),
    ),
  };
}

describe('captureSnapshot', () => {
  it('produces a versioned envelope with ONLY version/layout/toolbar keys (FR-009)', () => {
    const { api } = fakeApi(baseLayout(['editor', 'mixer']));

    const envelope = captureSnapshot(api, TOOLBAR);

    expect(Object.keys(envelope).sort()).toEqual(['layout', 'toolbar', 'version']);
    expect(envelope.version).toBe(SNAPSHOT_VERSION);
    expect(envelope.toolbar).toEqual(TOOLBAR);
  });

  it('normalizes popout groups into floating groups — an envelope never contains popouts', () => {
    const layout = {
      ...baseLayout(['editor']),
      floatingGroups: [
        { data: { views: ['info'], activeView: 'info', id: 'f1' }, position: { left: 10, top: 10, width: 300, height: 200 } },
      ],
      popoutGroups: [
        { data: { views: ['effects'], activeView: 'effects', id: 'p1' }, position: { left: 50, top: 60, width: 400, height: 300 } },
      ],
    };
    const { api } = fakeApi(layout);

    const envelope = captureSnapshot(api, TOOLBAR);

    expect(envelope.layout).not.toHaveProperty('popoutGroups');
    const floating = envelope.layout.floatingGroups as Array<{ data: { id: string } }>;
    expect(floating.map((g) => g.data.id)).toEqual(['f1', 'p1']);
  });
});

describe('snapshotsEqual', () => {
  it('is insensitive to object key order (stable comparison)', () => {
    const a = { version: 1, layout: { x: 1, y: 2 }, toolbar: TOOLBAR } as unknown as WorkspaceSnapshotEnvelope;
    const b = { toolbar: TOOLBAR, layout: { y: 2, x: 1 }, version: 1 } as unknown as WorkspaceSnapshotEnvelope;

    expect(snapshotsEqual(a, b)).toBe(true);
  });

  it('detects real differences', () => {
    const a = { version: 1, layout: { x: 1 }, toolbar: TOOLBAR } as unknown as WorkspaceSnapshotEnvelope;
    const b = { version: 1, layout: { x: 2 }, toolbar: TOOLBAR } as unknown as WorkspaceSnapshotEnvelope;

    expect(snapshotsEqual(a, b)).toBe(false);
  });
});

describe('applySnapshot', () => {
  const knownIds = ['editor', 'mixer', 'effects', 'info'];

  function envelope(layout: Record<string, unknown>): WorkspaceSnapshotEnvelope {
    return { version: 1, layout, toolbar: TOOLBAR } as WorkspaceSnapshotEnvelope;
  }

  it('passes a valid layout to fromJSON and applies the toolbar', () => {
    const { api, calls } = fakeApi({});
    const applied: unknown[] = [];

    applySnapshot(api, envelope(baseLayout(['editor', 'mixer'])), {
      knownPanelIds: knownIds,
      viewport: { width: 1200, height: 800 },
      applyToolbar: (toolbar) => applied.push(toolbar),
    });

    expect(calls).toHaveLength(1);
    expect(applied).toEqual([TOOLBAR]);
  });

  it('filters panels unknown to the current registry out of panels, grid and floating groups (FR-010)', () => {
    const layout = {
      ...baseLayout(['editor', 'ghostPanel']),
      floatingGroups: [
        { data: { views: ['ghostPanel'], activeView: 'ghostPanel', id: 'f1' }, position: { left: 0, top: 0, width: 100, height: 100 } },
        { data: { views: ['info'], activeView: 'info', id: 'f2' }, position: { left: 0, top: 0, width: 100, height: 100 } },
      ],
    };
    const { api, calls } = fakeApi({});

    applySnapshot(api, envelope(layout), {
      knownPanelIds: knownIds,
      viewport: { width: 1200, height: 800 },
      applyToolbar: () => {},
    });

    const sent = calls[0] as {
      panels: Record<string, unknown>;
      grid: { root: { data: Array<{ data: { views: string[] } }> } };
      floatingGroups: Array<{ data: { id: string } }>;
    };
    expect(Object.keys(sent.panels)).toEqual(['editor']);
    expect(sent.grid.root.data[0].data.views).toEqual(['editor']);
    expect(sent.floatingGroups.map((g) => g.data.id)).toEqual(['f2']); // empty ghost group dropped
  });

  it('clamps floating-group positions into the viewport (FR-011)', () => {
    const layout = {
      ...baseLayout(['editor']),
      floatingGroups: [
        { data: { views: ['info'], activeView: 'info', id: 'f1' }, position: { left: 5000, top: 4000, width: 600, height: 400 } },
      ],
    };
    const { api, calls } = fakeApi({});

    applySnapshot(api, envelope(layout), {
      knownPanelIds: knownIds,
      viewport: { width: 1000, height: 700 },
      applyToolbar: () => {},
    });

    const sent = calls[0] as {
      floatingGroups: Array<{ position: { left: number; top: number; width: number; height: number } }>;
    };
    const position = sent.floatingGroups[0].position;
    expect(position.left + position.width).toBeLessThanOrEqual(1000);
    expect(position.top + position.height).toBeLessThanOrEqual(700);
    expect(position.left).toBeGreaterThanOrEqual(0);
    expect(position.top).toBeGreaterThanOrEqual(0);
  });

  it('rejects malformed envelopes with a typed error (FR-010)', () => {
    const { api } = fakeApi({});
    const opts = { knownPanelIds: knownIds, viewport: { width: 1000, height: 700 }, applyToolbar: () => {} };

    for (const bad of [
      null,
      42,
      { version: 99, layout: {}, toolbar: TOOLBAR },
      { version: 1, layout: 'nope', toolbar: TOOLBAR },
      { version: 1, layout: {} }, // toolbar missing
    ]) {
      expect(() => applySnapshot(api, bad as unknown as WorkspaceSnapshotEnvelope, opts)).toThrow(
        SnapshotApplyError,
      );
    }
  });

  it('wraps engine fromJSON failures in a typed error (FR-010)', () => {
    const api = {
      toJSON: () => ({}),
      fromJSON: () => {
        throw new Error('engine rejected the layout');
      },
    } as unknown as DockviewApi;

    expect(() =>
      applySnapshot(api, envelope(baseLayout(['editor'])), {
        knownPanelIds: knownIds,
        viewport: { width: 1000, height: 700 },
        applyToolbar: () => {},
      }),
    ).toThrow(SnapshotApplyError);
  });
});
