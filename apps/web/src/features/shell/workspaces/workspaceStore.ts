import { create } from 'zustand';
import type { WorkspaceSnapshotEnvelope } from '@lib/apiClient';

/**
 * Session-only workspace state (§III — never persisted, no server data beyond the baseline copy):
 * which workspace is active on THIS screen and the snapshot it was applied from. Dirty = the live
 * capture no longer equals `baseline`; it is computed on demand (switch attempt, selector render),
 * not tracked continuously. The server-side last-active pointer is separate TanStack Query state.
 */

/** The built-in default workspace is a client constant — it has no server row (FR-006 by construction). */
export const BUILTIN_WORKSPACE_ID = '__builtin__';

interface WorkspaceSessionState {
  /** Active workspace id, or {@link BUILTIN_WORKSPACE_ID}. */
  readonly activeId: string;
  /** The snapshot the active workspace was applied/saved from — the dirty-check reference. */
  readonly baseline: WorkspaceSnapshotEnvelope | null;
  readonly setActive: (id: string, baseline: WorkspaceSnapshotEnvelope | null) => void;
  readonly setBaseline: (baseline: WorkspaceSnapshotEnvelope) => void;
}

export const useWorkspaceStore = create<WorkspaceSessionState>()((set) => ({
  activeId: BUILTIN_WORKSPACE_ID,
  baseline: null,

  setActive: (activeId, baseline) => set({ activeId, baseline }),

  setBaseline: (baseline) => set({ baseline }),
}));
