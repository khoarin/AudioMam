import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Check, ChevronDown, LayoutGrid } from 'lucide-react';
import { InertControl } from '@components/editor/InertControl';
import { Button } from '@components/ui/button';
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuCheckboxItem,
  DropdownMenuItem,
  DropdownMenuSeparator,
} from '@components/ui/dropdown-menu';
import { useFeatureFlag } from '@features/featureFlags/useFeatureFlag';
import { usePanelLayoutStore } from './panelLayoutStore';
import { useToolbarStore } from './toolbarStore';
import { BUILTIN_WORKSPACE_ID } from './workspaces/workspaceStore';
import { useWorkspaceActions } from './workspaces/useWorkspaceActions';
import { SaveWorkspaceDialog } from './workspaces/SaveWorkspaceDialog';
import { UnsavedChangesDialog } from './workspaces/UnsavedChangesDialog';
import { ManageWorkspacesDialog } from './workspaces/ManageWorkspacesDialog';

/** The pre-Workspaces inert chip — rendered while the `Workspaces` flag is off (zero regression). */
function InertWorkspaceSelector() {
  const { t } = useTranslation();

  return (
    <InertControl
      aria-label={t('shell.workspaceSelector.label')}
      className="border-border bg-background text-muted-foreground hover:bg-accent h-8 gap-1.5 border px-2"
    >
      <LayoutGrid className="size-3.5" />
      <span className="text-xs">{t('shell.workspaceSelector.default')}</span>
      <ChevronDown className="size-3" />
    </InertControl>
  );
}

/**
 * The functional workspace selector (Sprint 7, US1): lists the built-in default plus the user's
 * saved workspaces (server state via TanStack Query), switches with exact restore (FR-004), and
 * carries Save / Save-as / Manage. An unobtrusive dot marks unsaved layout changes; switching away
 * while dirty raises the Save / Discard / Cancel guard (FR-005). Save while the built-in default is
 * active routes to Save-as — the built-in cannot be overwritten (U1/FR-006).
 */
function WorkspaceMenu() {
  const { t } = useTranslation();
  const actions = useWorkspaceActions();
  const [manageOpen, setManageOpen] = useState(false);
  // Subscribe to the visibility mirror + toolbar so the unsaved-dot refreshes with layout changes.
  usePanelLayoutStore((state) => state.visibility);
  useToolbarStore((state) => state.shown);
  useToolbarStore((state) => state.iconOverrides);
  const dirty = actions.isDirty();

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="sm"
            className="border-border bg-background text-muted-foreground hover:bg-accent h-8 gap-1.5 border px-2"
          >
            <LayoutGrid className="size-3.5" aria-hidden />
            <span className="sr-only">{t('shell.workspaceSelector.label')}: </span>
            <span className="text-xs">{actions.activeName}</span>
            {dirty && (
              <>
                <span className="bg-info size-1.5 rounded-full" aria-hidden />
                <span className="sr-only">{t('shell.workspaces.unsavedDot')}</span>
              </>
            )}
            <ChevronDown className="size-3" aria-hidden />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuLabel>{t('shell.workspaces.menu.heading')}</DropdownMenuLabel>
          <DropdownMenuCheckboxItem
            checked={actions.activeId === BUILTIN_WORKSPACE_ID}
            onCheckedChange={() => actions.requestSwitch(BUILTIN_WORKSPACE_ID)}
          >
            {t('shell.workspaces.builtin')}
          </DropdownMenuCheckboxItem>
          {actions.workspaces.map((workspace) => (
            <DropdownMenuCheckboxItem
              key={workspace.id}
              checked={workspace.id === actions.activeId}
              onCheckedChange={() => actions.requestSwitch(workspace.id)}
            >
              <span className="flex-1">{workspace.name}</span>
              {workspace.isDefault && (
                <Check className="text-muted-foreground ml-2 size-3" aria-hidden />
              )}
            </DropdownMenuCheckboxItem>
          ))}
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => actions.saveInPlace()}>
            {t('shell.workspaces.menu.save')}
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => actions.openSaveAs()}>
            {t('shell.workspaces.menu.saveAs')}
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => setManageOpen(true)}>
            {t('shell.workspaces.menu.manage')}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <SaveWorkspaceDialog
        open={actions.saveDialog.open}
        onOpenChange={actions.saveDialog.onOpenChange}
        title={t('shell.workspaces.saveDialog.title')}
        submitLabel={t('shell.workspaces.saveDialog.confirm')}
        onSubmit={actions.saveDialog.submit}
      />
      <UnsavedChangesDialog
        open={actions.guard.open}
        workspaceName={actions.activeName}
        onSave={actions.guard.onSave}
        onDiscard={actions.guard.onDiscard}
        onCancel={actions.guard.onCancel}
      />
      <ManageWorkspacesDialog
        open={manageOpen}
        onOpenChange={setManageOpen}
        onDeleted={actions.handleDeleted}
      />
    </>
  );
}

/** The workspace selector in the app bar: functional behind the `Workspaces` flag, inert otherwise. */
export function WorkspaceSelector() {
  const { enabled } = useFeatureFlag('Workspaces');
  return enabled ? <WorkspaceMenu /> : <InertWorkspaceSelector />;
}
