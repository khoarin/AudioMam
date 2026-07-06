import { useTranslation } from 'react-i18next';
import { ChevronDown } from 'lucide-react';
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
import { hideablePanels } from './panelRegistry';
import { usePanelLayoutStore } from './panelLayoutStore';
import { useDockApi } from './dockApi';
import { setPanelVisible } from './panelVisibility';

/**
 * The app-bar **View** menu: lists every registered panel as an accessible checkbox toggle (Radix →
 * `role="menuitemcheckbox"` + `aria-checked`) reflecting its shown/hidden state, plus a **Reset layout**
 * command. Checkmarks render from the `panelLayoutStore` mirror; toggling drives the **dock API
 * directly** (native add/remove — 013 C1: the engine owns visibility). Reset rebuilds the default
 * arrangement. No persistence — cross-reload restoration is the Workspaces feature.
 */
export function ViewMenu() {
  const { t } = useTranslation();
  const visibility = usePanelLayoutStore((state) => state.visibility);
  const resetToDefault = usePanelLayoutStore((state) => state.resetToDefault);
  const dockApi = useDockApi();

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="sm" className="h-8 gap-1 px-2">
          {t('shell.view.menuLabel')}
          <ChevronDown className="size-3.5" aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        <DropdownMenuLabel>{t('shell.view.panelsHeading')}</DropdownMenuLabel>
        {hideablePanels().map((panel) => (
          <DropdownMenuCheckboxItem
            key={panel.id}
            checked={visibility[panel.id]}
            onCheckedChange={(checked) =>
              dockApi && setPanelVisible(dockApi, t, panel.id, checked === true)
            }
            onSelect={(event) => event.preventDefault()}
          >
            {t(panel.titleKey)}
          </DropdownMenuCheckboxItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => resetToDefault()}>
          {t('shell.view.resetLayout')}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
