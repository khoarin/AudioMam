import { useEffect, useMemo, useState } from 'react';
import type { ComponentType, ReactElement } from 'react';

/**
 * Test mock for `dockview-react`.
 *
 * Dockview measures the DOM (ResizeObserver/getBoundingClientRect), which jsdom does not implement, so
 * the real `DockviewReact` renders no panel content under Vitest. This mock simulates the
 * `onReady`/`api` flow and — since the 013 visibility inversion — is **reactive to imperative calls**:
 * `addPanel`/`removePanel`/`clear`/`fromJSON` update the rendered panel set and fire
 * `onDidAddPanel`/`onDidRemovePanel`, so RTL can verify the dock-owned visibility mirror and
 * menu-driven show/hide. `toJSON`/`fromJSON` carry a minimal `SerializedDockview`-shaped payload
 * (panel set only) for workspace snapshot tests. Geometry (sizes, drags, floats) has no jsdom
 * equivalent and is verified in Playwright.
 */

interface AddedPanel {
  readonly id: string;
  readonly component: string;
  readonly params?: Record<string, unknown>;
  readonly title?: string;
}

type PanelComponent = ComponentType<{ params: unknown; api: unknown; containerApi: unknown }>;

interface MockDockviewProps {
  readonly components: Record<string, PanelComponent>;
  readonly onReady?: (event: { api: MockApi }) => void;
}

interface GroupApi {
  setSize: (size: { width?: number; height?: number }) => void;
  setConstraints: (c: {
    minimumWidth?: number;
    maximumWidth?: number;
    minimumHeight?: number;
    maximumHeight?: number;
  }) => void;
  onDidDimensionsChange: (listener: () => void) => { dispose: () => void };
  readonly width: number;
  readonly height: number;
}

interface PanelHandle {
  readonly id: string;
  group: { locked: boolean; api: GroupApi & { location: { type: string } } };
  readonly api: { setActive: () => void; moveTo: (options: unknown) => void; close: () => void };
}

/** The minimal SerializedDockview-shaped payload the mock round-trips. */
interface MockSerializedDockview {
  grid: { root: { type: string; data: unknown[] }; width: number; height: number; orientation: string };
  panels: Record<string, { id: string; contentComponent?: string; params?: Record<string, unknown>; title?: string }>;
  floatingGroups?: unknown[];
}

interface MockApi {
  addPanel: (options: AddedPanel) => PanelHandle;
  removePanel: (panel: PanelHandle | string) => void;
  getPanel: (id: string) => PanelHandle | undefined;
  clear: () => void;
  toJSON: () => MockSerializedDockview;
  fromJSON: (data: MockSerializedDockview) => void;
  addFloatingGroup: (item: unknown, options?: unknown) => void;
  readonly floatingGroups: unknown[];
  readonly panels: PanelHandle[];
  readonly groups: unknown[];
  onDidAddPanel: (listener: () => void) => { dispose: () => void };
  onDidRemovePanel: (listener: () => void) => { dispose: () => void };
  onDidLayoutChange: (listener: () => void) => { dispose: () => void };
  onWillDragGroup: (listener: () => void) => { dispose: () => void };
  onWillDragPanel: (listener: () => void) => { dispose: () => void };
  onWillShowOverlay: (listener: () => void) => { dispose: () => void };
  onWillDrop: (listener: () => void) => { dispose: () => void };
}

interface MockState {
  panels: AddedPanel[];
  addListeners: Array<() => void>;
  removeListeners: Array<() => void>;
  layoutListeners: Array<() => void>;
}

function subscribe(list: Array<() => void>, listener: () => void): { dispose: () => void } {
  list.push(listener);
  return {
    dispose: () => {
      const index = list.indexOf(listener);
      if (index >= 0) list.splice(index, 1);
    },
  };
}

export function DockviewReact({ components, onReady }: MockDockviewProps): ReactElement {
  // `panels` (state) drives rendering; `state.panels` (mutable, inside the memo) gives the api
  // synchronous reads (getPanel/toJSON) between renders. Mutations update both.
  const [panels, setPanels] = useState<AddedPanel[]>([]);

  const api = useMemo<MockApi>(() => {
    const state: MockState = { panels: [], addListeners: [], removeListeners: [], layoutListeners: [] };
    const commit = () => setPanels([...state.panels]);
    const handleFor = (id: string): PanelHandle => ({
      id,
      group: {
        locked: false,
        api: {
          setSize: () => {},
          setConstraints: () => {},
          onDidDimensionsChange: () => ({ dispose: () => {} }),
          width: 0,
          height: 0,
          location: { type: 'grid' },
        },
      },
      api: {
        setActive: () => {},
        moveTo: () => {},
        close: () => mock.removePanel(id),
      },
    });
    const notify = (listeners: Array<() => void>) => {
      listeners.slice().forEach((listener) => listener());
      state.layoutListeners.slice().forEach((listener) => listener());
      commit();
    };

    const mock: MockApi = {
      addPanel: (options) => {
        state.panels.push(options);
        notify(state.addListeners);
        return handleFor(options.id);
      },
      removePanel: (panel) => {
        const id = typeof panel === 'string' ? panel : panel.id;
        const index = state.panels.findIndex((p) => p.id === id);
        if (index >= 0) {
          state.panels.splice(index, 1);
          notify(state.removeListeners);
        }
      },
      getPanel: (id) => (state.panels.some((p) => p.id === id) ? handleFor(id) : undefined),
      clear: () => {
        if (state.panels.length === 0) return;
        state.panels.length = 0;
        notify(state.removeListeners);
      },
      toJSON: () => ({
        grid: { root: { type: 'branch', data: [] }, width: 800, height: 600, orientation: 'HORIZONTAL' },
        panels: Object.fromEntries(
          state.panels.map((p) => [
            p.id,
            { id: p.id, contentComponent: p.component, params: p.params, title: p.title ?? p.id },
          ]),
        ),
        floatingGroups: [],
      }),
      fromJSON: (data) => {
        state.panels.length = 0;
        for (const [id, panel] of Object.entries(data.panels ?? {})) {
          state.panels.push({
            id,
            component: panel.contentComponent ?? 'panel',
            params: panel.params,
            title: panel.title,
          });
        }
        notify(state.removeListeners);
        notify(state.addListeners);
      },
      addFloatingGroup: () => {},
      get floatingGroups() {
        return [];
      },
      get panels() {
        return state.panels.map((p) => handleFor(p.id));
      },
      get groups() {
        return [];
      },
      onDidAddPanel: (listener) => subscribe(state.addListeners, listener),
      onDidRemovePanel: (listener) => subscribe(state.removeListeners, listener),
      onDidLayoutChange: (listener) => subscribe(state.layoutListeners, listener),
      onWillDragGroup: () => ({ dispose: () => {} }),
      onWillDragPanel: () => ({ dispose: () => {} }),
      onWillShowOverlay: () => ({ dispose: () => {} }),
      onWillDrop: () => ({ dispose: () => {} }),
    };
    return mock;
  }, []);

  // The real DockviewReact fires onReady after mount (not during render); mirror that so hosts can
  // safely update external stores from onReady and event listeners.
  useEffect(() => {
    onReady?.({ api });
  }, [onReady, api]);

  return (
    <div data-testid="dockview-mock">
      {panels.map((panel) => {
        const Component = components[panel.component];
        return Component ? (
          <Component key={panel.id} params={panel.params} api={{}} containerApi={api} />
        ) : null;
      })}
    </div>
  );
}
