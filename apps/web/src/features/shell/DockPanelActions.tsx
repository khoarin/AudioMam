import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { MoreVertical } from 'lucide-react';
import type {
  DockviewApi,
  DockviewGroupPanel,
  IDockviewHeaderActionsProps,
  IDockviewPanel,
  Position,
} from 'dockview-react';
import { Button } from '@components/ui/button';
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuItem,
  DropdownMenuSeparator,
} from '@components/ui/dropdown-menu';
import { PANEL_REGISTRY, panelsInRegion } from './panelRegistry';
import { REGION_IDS } from './types';
import type { DockPanelParams } from './dockPanels';
import type { RegionId } from './types';

/**
 * The keyboard/ARIA layer (FR-012) — the **one sanctioned exception** to "remove all customizations".
 * Native Dockview docking is pointer-drag-first, so this group-header menu gives every drag action a
 * keyboard-reachable equivalent: **Move to <region>**, **Float / Re-dock**, **Close** for the active
 * panel. It is a `rightHeaderActionsComponent` (a header action, NOT a custom tab), built on shadcn's
 * keyboard-operable `DropdownMenu`, and it calls only documented Dockview APIs (`panel.api.moveTo`,
 * `containerApi.addFloatingGroup`, `group.api.location`, `panel.api.close`) — it never re-introduces the
 * removed geometry/guard behavior (§VI non-negotiable; §I sanctions a keyboard/ARIA layer).
 */

/** The drop position that docks a panel against a region edge (or as a tab in the centre). */
const REGION_POSITION: Record<RegionId, Position> = {
  left: 'left',
  right: 'right',
  center: 'center',
  bottom: 'bottom',
};

/** A grid (docked, non-floating) group other than the active panel's own, if any. */
function firstGridGroupExcept(
  api: DockviewApi,
  active: IDockviewPanel,
): DockviewGroupPanel | undefined {
  return api.groups.find((group) => group.api.location.type === 'grid' && group !== active.group);
}

/** Move the active panel into the given region: join an existing region group, else dock beside the editor. */
function moveActiveTo(api: DockviewApi, active: IDockviewPanel, region: RegionId): void {
  const sibling = panelsInRegion(region)
    .filter((panel) => panel.id !== active.id)
    .map((panel) => api.getPanel(panel.id))
    .find((panel): panel is IDockviewPanel => !!panel);
  if (sibling) {
    active.api.moveTo({ group: sibling.group, position: 'center' });
    return;
  }
  const editor = api.getPanel('editor');
  const targetGroup =
    (editor && editor !== active ? editor.group : undefined) ?? firstGridGroupExcept(api, active);
  if (targetGroup) active.api.moveTo({ group: targetGroup, position: REGION_POSITION[region] });
}

/** Re-dock a floating panel into the grid (joins the first grid group). */
function redockActive(api: DockviewApi, active: IDockviewPanel): void {
  const target = firstGridGroupExcept(api, active);
  if (target) active.api.moveTo({ group: target, position: 'center' });
}

export function DockPanelActions({ activePanel, containerApi, group }: IDockviewHeaderActionsProps) {
  const { t } = useTranslation();
  // Track the group's location live: floating a group does NOT re-render the header actions, so a
  // render-time read would leave the menu offering "Float" on an already-floating group.
  const [locationType, setLocationType] = useState(group.api.location.type);
  const [trackedGroup, setTrackedGroup] = useState(group);
  if (trackedGroup !== group) {
    // Reset derived state when the group prop changes (React's render-phase adjustment pattern).
    setTrackedGroup(group);
    setLocationType(group.api.location.type);
  }
  useEffect(() => {
    const subscription = group.api.onDidLocationChange((event) =>
      setLocationType(event.location.type),
    );
    return () => subscription.dispose();
  }, [group]);
  if (!activePanel) return null;
  const params = activePanel.params as DockPanelParams | undefined;
  const panelId = params?.panelId;
  const definition = PANEL_REGISTRY.find((panel) => panel.id === panelId);
  const title = definition ? t(definition.titleKey) : (panelId ?? activePanel.id);
  const isFloating = locationType === 'floating';

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="size-7"
          aria-label={t('shell.dock.actions', { panel: title })}
        >
          <MoreVertical className="size-4" aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuLabel>{t('shell.dock.moveHeading')}</DropdownMenuLabel>
        {REGION_IDS.map((region) => (
          <DropdownMenuItem
            key={region}
            onSelect={() => moveActiveTo(containerApi, activePanel, region)}
          >
            {t(`shell.move.${region}`)}
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        {isFloating ? (
          <DropdownMenuItem onSelect={() => redockActive(containerApi, activePanel)}>
            {t('shell.redock.command')}
          </DropdownMenuItem>
        ) : (
          <DropdownMenuItem onSelect={() => containerApi.addFloatingGroup(group)}>
            {t('shell.float.command')}
          </DropdownMenuItem>
        )}
        <DropdownMenuItem onSelect={() => activePanel.api.close()}>
          {t('shell.dock.close')}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
