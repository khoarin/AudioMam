import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  getWorkspace,
  type Workspace,
  type WorkspaceSnapshotEnvelope,
  type WorkspaceUiState,
} from '@lib/apiClient';
import { PANEL_REGISTRY } from '../panelRegistry';
import { usePanelLayoutStore } from '../panelLayoutStore';
import { useToolbarStore } from '../toolbarStore';
import { useDockApi } from '../dockApi';
import { useCreateWorkspace, useSetUiState, useUpdateWorkspace, useWorkspaces, workspaceKeys } from './api';
import { BUILTIN_WORKSPACE_ID, useWorkspaceStore } from './workspaceStore';
import { SnapshotApplyError, applySnapshot, captureSnapshot, snapshotsEqual } from './snapshot';

const KNOWN_PANEL_IDS = PANEL_REGISTRY.map((panel) => panel.id);

/**
 * Workspace switching/saving orchestration (US1): capture/apply glue between the dock engine, the
 * toolbar store, the server (TanStack Query) and the session `workspaceStore`, plus the
 * Save / Discard / Cancel guard state (FR-005) and the save-as dialog state. Applying walks the
 * unified fallback chain on failure — designated default, else built-in default (FR-006/FR-010) —
 * and every failure leaves the on-screen arrangement untouched with a toast (FR-012).
 */
export function useWorkspaceActions() {
  const { t } = useTranslation();
  const dockApi = useDockApi();
  const queryClient = useQueryClient();
  const { data: workspaces } = useWorkspaces();
  const activeId = useWorkspaceStore((state) => state.activeId);
  const baseline = useWorkspaceStore((state) => state.baseline);
  const setActive = useWorkspaceStore((state) => state.setActive);
  const setBaseline = useWorkspaceStore((state) => state.setBaseline);
  const applyToolbarConfig = useToolbarStore((state) => state.applyConfig);
  const resetToolbar = useToolbarStore((state) => state.resetToDefault);
  const resetLayout = usePanelLayoutStore((state) => state.resetToDefault);
  const createMutation = useCreateWorkspace();
  const updateMutation = useUpdateWorkspace();
  const uiStateMutation = useSetUiState();

  const [saveDialogOpen, setSaveDialogOpen] = useState(false);
  /** Guard state: the workspace id the user tried to switch to while dirty (null = no guard). */
  const [pendingTarget, setPendingTarget] = useState<string | null>(null);
  /** Switch to continue with after a guard-triggered save-as completes (U1 flow). */
  const [continueTo, setContinueTo] = useState<string | null>(null);

  const captureCurrent = useCallback((): WorkspaceSnapshotEnvelope | null => {
    if (!dockApi) return null;
    const { shown, iconOverrides } = useToolbarStore.getState();
    return captureSnapshot(dockApi, { shown, iconOverrides });
  }, [dockApi]);

  // Seed the dirty-check baseline from the first capture once the dock is ready.
  useEffect(() => {
    if (dockApi && baseline === null) {
      const snapshot = captureCurrent();
      if (snapshot) setActive(activeId, snapshot);
    }
  }, [dockApi, baseline, activeId, captureCurrent, setActive]);

  const isDirty = useCallback(() => {
    const snapshot = captureCurrent();
    return !!(snapshot && baseline && !snapshotsEqual(snapshot, baseline));
  }, [captureCurrent, baseline]);

  /** Record the active selection server-side (FR-013) — best-effort bookkeeping, silent on failure.
   *  PUT replaces the WHOLE ui-state, so the browser display mode is carried over (read-modify-write). */
  const recordActive = useCallback(
    (workspaceId: string | null, isBuiltin: boolean) => {
      const current = queryClient.getQueryData<WorkspaceUiState>(workspaceKeys.uiState());
      uiStateMutation.mutate(
        {
          activeWorkspaceId: workspaceId,
          activeIsBuiltin: isBuiltin,
          browserDisplayMode: current?.browserDisplayMode ?? null,
        },
        { onError: () => undefined },
      );
    },
    [queryClient, uiStateMutation],
  );

  /** Apply the shipped default arrangement + toolbar (the built-in default workspace). */
  const applyBuiltin = useCallback(() => {
    resetLayout();
    resetToolbar();
    setActive(BUILTIN_WORKSPACE_ID, captureCurrent());
    recordActive(null, true);
  }, [resetLayout, resetToolbar, setActive, captureCurrent, recordActive]);

  /** Fallback chain after a failed apply: designated default, else built-in (unified — FR-006/FR-007). */
  const applyFallback = useCallback(
    async (excludeId: string) => {
      const designated = (workspaces ?? []).find((w) => w.isDefault && w.id !== excludeId);
      if (designated && dockApi) {
        try {
          const full = await queryClient.fetchQuery({
            queryKey: workspaceKeys.detail(designated.id),
            queryFn: () => getWorkspace(designated.id),
          });
          applySnapshot(dockApi, full.snapshot, {
            knownPanelIds: KNOWN_PANEL_IDS,
            applyToolbar: applyToolbarConfig,
          });
          setActive(full.id, full.snapshot);
          recordActive(full.id, false);
          return;
        } catch {
          // fall through to the built-in default
        }
      }
      applyBuiltin();
    },
    [workspaces, dockApi, queryClient, applyToolbarConfig, setActive, recordActive, applyBuiltin],
  );

  /** Apply a fetched workspace; degrades along the fallback chain, never leaves a broken shell (FR-010). */
  const applyWorkspace = useCallback(
    async (workspace: Workspace) => {
      if (!dockApi) return;
      try {
        applySnapshot(dockApi, workspace.snapshot, {
          knownPanelIds: KNOWN_PANEL_IDS,
          applyToolbar: applyToolbarConfig,
        });
        setActive(workspace.id, workspace.snapshot);
        recordActive(workspace.id, false);
        toast.success(t('shell.workspaces.toasts.applied', { name: workspace.name }));
      } catch (error) {
        if (!(error instanceof SnapshotApplyError)) throw error;
        await applyFallback(workspace.id);
        toast.warning(t('shell.workspaces.toasts.applyFallback'));
      }
    },
    [dockApi, applyToolbarConfig, setActive, recordActive, t, applyFallback],
  );

  const doSwitch = useCallback(
    async (id: string) => {
      if (!dockApi) return;
      if (id === BUILTIN_WORKSPACE_ID) {
        applyBuiltin();
        return;
      }
      try {
        const workspace = await queryClient.fetchQuery({
          queryKey: workspaceKeys.detail(id),
          queryFn: () => getWorkspace(id),
        });
        await applyWorkspace(workspace);
      } catch {
        toast.error(t('shell.workspaces.toasts.actionFailed')); // arrangement untouched (FR-012)
      }
    },
    [dockApi, applyBuiltin, queryClient, applyWorkspace, t],
  );

  /** Menu entry point: switch, or raise the guard when there are unsaved changes (FR-005). */
  const requestSwitch = useCallback(
    (id: string) => {
      if (id === activeId) return;
      if (isDirty()) setPendingTarget(id);
      else void doSwitch(id);
    },
    [activeId, isDirty, doSwitch],
  );

  /** Update the active named workspace in place; routed to save-as for the built-in (U1/FR-006). */
  const saveInPlace = useCallback(
    (thenSwitchTo?: string | null) => {
      if (activeId === BUILTIN_WORKSPACE_ID) {
        setContinueTo(thenSwitchTo ?? null);
        setSaveDialogOpen(true);
        return;
      }
      const snapshot = captureCurrent();
      if (!snapshot) return;
      updateMutation.mutate(
        { id: activeId, snapshot },
        {
          onSuccess: (updated) => {
            setBaseline(updated.snapshot);
            toast.success(t('shell.workspaces.toasts.saved', { name: updated.name }));
            if (thenSwitchTo) void doSwitch(thenSwitchTo);
          },
          onError: () => toast.error(t('shell.workspaces.toasts.actionFailed')),
        },
      );
    },
    [activeId, captureCurrent, updateMutation, setBaseline, t, doSwitch],
  );

  /** Save-as submit (rejects with ApiError → the dialog maps the problem code to a field error). */
  const saveAsSubmit = useCallback(
    async (name: string) => {
      const snapshot = captureCurrent();
      if (!snapshot) return;
      const created = await createMutation.mutateAsync({ name, snapshot });
      setActive(created.id, created.snapshot);
      recordActive(created.id, false); // save-as activates the new workspace (FR-013)
      toast.success(t('shell.workspaces.toasts.saved', { name: created.name }));
      const target = continueTo;
      setContinueTo(null);
      if (target && target !== created.id) await doSwitch(target);
    },
    [captureCurrent, createMutation, setActive, recordActive, t, continueTo, doSwitch],
  );

  // --- guard actions (FR-005) ---
  const guardCancel = useCallback(() => setPendingTarget(null), []);
  const guardDiscard = useCallback(() => {
    const target = pendingTarget;
    setPendingTarget(null);
    if (target) void doSwitch(target);
  }, [pendingTarget, doSwitch]);
  const guardSave = useCallback(() => {
    const target = pendingTarget;
    setPendingTarget(null);
    saveInPlace(target);
  }, [pendingTarget, saveInPlace]);

  /** After a workspace is deleted: when it was the active one, walk the fallback chain (FR-006). */
  const handleDeleted = useCallback(
    (deletedId: string) => {
      if (deletedId === activeId) void applyFallback(deletedId);
    },
    [activeId, applyFallback],
  );

  const activeName =
    activeId === BUILTIN_WORKSPACE_ID
      ? t('shell.workspaces.builtin')
      : (workspaces?.find((w) => w.id === activeId)?.name ?? t('shell.workspaces.builtin'));

  return {
    workspaces: workspaces ?? [],
    activeId,
    activeName,
    isDirty,
    requestSwitch,
    saveInPlace: () => saveInPlace(null),
    openSaveAs: () => setSaveDialogOpen(true),
    saveDialog: { open: saveDialogOpen, onOpenChange: setSaveDialogOpen, submit: saveAsSubmit },
    guard: { open: pendingTarget !== null, onSave: guardSave, onDiscard: guardDiscard, onCancel: guardCancel },
    doSwitch,
    applyWorkspace,
    applyBuiltin,
    handleDeleted,
  };
}
