import { useTranslation } from 'react-i18next';
import { Bell, Waves } from 'lucide-react';
import {
  Menubar,
  MenubarMenu,
  MenubarTrigger,
  MenubarContent,
  MenubarItem,
  MenubarCheckboxItem,
  MenubarSeparator,
} from '@components/ui/menubar';
import { InertControl } from '@components/editor/InertControl';
import { ThemeToggle } from '@features/theme/ThemeToggle';
import { AccountMenu } from '@features/editor/panels/AccountMenu';
import { useFeatureFlag } from '@features/featureFlags/useFeatureFlag';
import { DocumentTitle } from './DocumentTitle';
import { WorkspaceSelector } from './WorkspaceSelector';
import { ViewMenu } from './ViewMenu';
import { commandsByGroup } from './commandRegistry';
import { hideablePanels } from './panelRegistry';
import { usePanelLayoutStore } from './panelLayoutStore';
import { useDockApi } from './dockApi';
import { setPanelVisible } from './panelVisibility';
import { useCustomizeStore } from './customizeStore';
import type { MenuGroup } from './types';

/** Inert top-tier menu labels (flag off) — the Sprint 2 fallback. The functional menu bar + customizable
 *  toolbar arrive with the `ToolbarCustomization` flag. The **View** menu (panel show/hide, FR-004) is
 *  rendered separately as {@link ViewMenu} alongside these labels. */
function InertMenuBar() {
  const { t } = useTranslation();
  const noop = (event: Event) => event.preventDefault();
  const menus = ['file', 'edit', 'effects'] as const;

  return (
    <Menubar aria-label={t('shell.menu.label')}>
      {menus.map((menu) => (
        <MenubarMenu key={menu}>
          <MenubarTrigger>{t(`shell.menu.${menu}`)}</MenubarTrigger>
          <MenubarContent>
            <MenubarItem onSelect={noop}>{t('shell.placeholder.notAvailable')}</MenubarItem>
          </MenubarContent>
        </MenubarMenu>
      ))}
    </Menubar>
  );
}

/**
 * The Sprint 6 **functional main menu bar** (FR-008/FR-009/FR-010). Top-level menus render their grouped
 * commands from `commandRegistry` (placeholders **disabled**); the **View** menu is folded in as a menu
 * of panel checkboxes driving `panelLayoutStore` (the reused S3 show/hide — no regression); the **Tools**
 * menu carries the "Customize toolbar…" action. The bar's **structure is fixed** — there is no menu-item
 * add/hide/reorder affordance (FR-015/Q2).
 */
function FunctionalMenuBar() {
  const { t } = useTranslation();
  const visibility = usePanelLayoutStore((state) => state.visibility);
  const resetToDefault = usePanelLayoutStore((state) => state.resetToDefault);
  const dockApi = useDockApi();
  const openCustomize = useCustomizeStore((state) => state.setOpen);
  const groups: readonly MenuGroup[] = ['file', 'edit', 'effects', 'view', 'tools'];

  return (
    <Menubar aria-label={t('shell.menu.label')}>
      {groups.map((group) => (
        <MenubarMenu key={group}>
          <MenubarTrigger>{t(`shell.menu.${group}`)}</MenubarTrigger>
          <MenubarContent>
            {group === 'view'
              ? [
                  ...hideablePanels().map((panel) => (
                    <MenubarCheckboxItem
                      key={panel.id}
                      checked={visibility[panel.id]}
                      onCheckedChange={(checked) =>
                        dockApi && setPanelVisible(dockApi, t, panel.id, checked === true)
                      }
                      onSelect={(event) => event.preventDefault()}
                    >
                      {t(panel.titleKey)}
                    </MenubarCheckboxItem>
                  )),
                  <MenubarSeparator key="view-reset-sep" />,
                  <MenubarItem key="view-reset" onSelect={() => resetToDefault()}>
                    {t('shell.view.resetLayout')}
                  </MenubarItem>,
                ]
              : commandsByGroup(group).map((cmd) =>
                  cmd.kind === 'action' ? (
                    <MenubarItem
                      key={cmd.id}
                      onSelect={() => cmd.action === 'customize-toolbar' && openCustomize(true)}
                    >
                      {t(cmd.labelKey)}
                    </MenubarItem>
                  ) : (
                    <MenubarItem key={cmd.id} disabled>
                      {t(cmd.labelKey)}
                    </MenubarItem>
                  ),
                )}
          </MenubarContent>
        </MenubarMenu>
      ))}
    </Menubar>
  );
}

/**
 * The app bar (tier 1 of the two-tier header, FR-002): brand identity + menu bar on the left, a centered
 * static document title, and the utility cluster on the right. The menu bar is functional when the
 * `ToolbarCustomization` flag is on (Sprint 6) and the inert Sprint 2 labels otherwise.
 */
export function AppBar() {
  const { t, i18n } = useTranslation();
  const { enabled } = useFeatureFlag('ToolbarCustomization');

  return (
    <div
      data-slot="app-bar"
      className="border-border bg-muted text-foreground flex h-12 shrink-0 items-center gap-3 border-b px-3"
    >
      <div className="flex items-center gap-3">
        <span className="text-info flex items-center gap-2 text-sm font-semibold">
          <Waves className="size-5" aria-hidden />
          <span className="text-foreground">{t('shell.brand')}</span>
        </span>
        {enabled ? (
          <FunctionalMenuBar />
        ) : (
          <>
            <InertMenuBar />
            <ViewMenu />
          </>
        )}
      </div>

      <DocumentTitle className="flex-1" />

      <div className="flex items-center gap-2">
        <WorkspaceSelector />
        <InertControl
          aria-label={t('shell.notifications.label')}
          className="text-muted-foreground hover:bg-accent size-8"
        >
          <Bell className="size-4" />
        </InertControl>
        <label className="text-muted-foreground flex items-center gap-2 text-sm">
          <span className="sr-only">{t('language.label')}</span>
          <select
            aria-label={t('language.label')}
            className="border-border bg-background rounded-(--radius) border px-2 py-1"
            value={i18n.language}
            onChange={(event) => void i18n.changeLanguage(event.target.value)}
          >
            <option value="en">{t('language.en')}</option>
            <option value="vi">{t('language.vi')}</option>
          </select>
        </label>
        <ThemeToggle />
        <AccountMenu />
      </div>
    </div>
  );
}
