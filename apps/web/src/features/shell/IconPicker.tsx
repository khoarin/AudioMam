import { createElement } from 'react';
import { useTranslation } from 'react-i18next';
import { RotateCcw } from 'lucide-react';
import { Button } from '@components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@components/ui/dropdown-menu';
import { ICON_REGISTRY, resolveIcon } from './iconRegistry';
import { command as findCommand } from './commandRegistry';
import { useToolbarStore } from './toolbarStore';
import { announce } from './announce';
import type { CommandId } from './types';

/**
 * Icon picker for one toolbar button (Sprint 6, FR-006/Q1/FR-012). A keyboard-navigable menu of the
 * **built-in icon set only** (no custom upload). Selecting writes the icon override; a reset item clears
 * it back to the command's default. Opening and dismissing without choosing leaves the icon unchanged.
 */
export function IconPicker({ commandId }: { commandId: CommandId }) {
  const { t } = useTranslation();
  const iconOverrides = useToolbarStore((state) => state.iconOverrides);
  const setIcon = useToolbarStore((state) => state.setIcon);
  const resetIcon = useToolbarStore((state) => state.resetIcon);
  const definition = findCommand(commandId);
  const label = t(definition?.labelKey ?? commandId);
  const current = resolveIcon(iconOverrides[commandId], definition?.defaultIcon ?? 'settings');

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={t('shell.customize.changeIcon', { command: label })}
        >
          {createElement(current, { className: 'size-4' })}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuLabel>{t('shell.iconPicker.title')}</DropdownMenuLabel>
        <div
          role="group"
          aria-label={t('shell.iconPicker.label')}
          className="grid grid-cols-4 gap-1 p-1"
        >
          {ICON_REGISTRY.map((icon) => {
            const Glyph = icon.component;
            return (
              <DropdownMenuItem
                key={icon.id}
                aria-label={t(icon.labelKey)}
                className="justify-center"
                onSelect={() => {
                  setIcon(commandId, icon.id);
                  announce(t('shell.customize.iconChanged', { command: label }));
                }}
              >
                <Glyph className="size-4" />
              </DropdownMenuItem>
            );
          })}
        </div>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          aria-label={t('shell.customize.resetIcon', { command: label })}
          onSelect={() => {
            resetIcon(commandId);
            announce(t('shell.customize.iconChanged', { command: label }));
          }}
        >
          <RotateCcw className="size-4" />
          {t('shell.customize.resetIcon', { command: label })}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
