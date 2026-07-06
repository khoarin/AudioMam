import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronDown, ChevronUp, Plus, RotateCcw, X } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@components/ui/dialog';
import { Button } from '@components/ui/button';
import { useToolbarStore } from './toolbarStore';
import { useCustomizeStore } from './customizeStore';
import { availableCommands, command as findCommand } from './commandRegistry';
import { resolveIcon } from './iconRegistry';
import { announce } from './announce';
import { IconPicker } from './IconPicker';
import type { CommandId } from './types';

/**
 * The "Customize toolbar" dialog (Sprint 6, FR-002/003/004/005/006/012). Lists the **shown** toolbar
 * buttons (with hide, keyboard move up/down, and change-icon) and the **available** commands (with add),
 * plus a confirmed reset-to-default. Reorder is keyboard-operable (move buttons — no pointer-only drag,
 * FR-005). Every change is announced via the shared live region. Open state is shared (`customizeStore`)
 * so the toolbar affordance and the menu command both target this one dialog.
 */
export function CustomizeToolbar() {
  const { t } = useTranslation();
  const open = useCustomizeStore((state) => state.open);
  const setOpen = useCustomizeStore((state) => state.setOpen);
  const shown = useToolbarStore((state) => state.shown);
  const iconOverrides = useToolbarStore((state) => state.iconOverrides);
  const addButton = useToolbarStore((state) => state.addButton);
  const hideButton = useToolbarStore((state) => state.hideButton);
  const reorder = useToolbarStore((state) => state.reorder);
  const resetToDefault = useToolbarStore((state) => state.resetToDefault);
  const [confirmReset, setConfirmReset] = useState(false);

  const label = (id: CommandId) => t(findCommand(id)?.labelKey ?? id);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t('shell.customize.title')}</DialogTitle>
          <DialogDescription>{t('shell.customize.description')}</DialogDescription>
        </DialogHeader>

        <section aria-label={t('shell.customize.shownHeading')} className="flex flex-col gap-1">
          <h3 className="text-muted-foreground text-xs font-medium">
            {t('shell.customize.shownHeading')}
          </h3>
          {shown.length === 0 ? (
            <p className="text-muted-foreground py-2 text-sm">{t('shell.customize.empty')}</p>
          ) : (
            <ul className="flex flex-col">
              {shown.map((id, index) => {
                const definition = findCommand(id);
                const Icon = resolveIcon(iconOverrides[id], definition?.defaultIcon ?? 'settings');
                return (
                  <li key={id} className="hover:bg-accent flex items-center gap-2 rounded-md px-2 py-1">
                    <Icon className="size-4 shrink-0" aria-hidden />
                    <span className="flex-1 text-sm">{label(id)}</span>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label={t('shell.customize.moveUp', { command: label(id) })}
                      disabled={index === 0}
                      onClick={() => {
                        reorder(id, 'up');
                        announce(t('shell.customize.movedUp', { command: label(id) }));
                      }}
                    >
                      <ChevronUp className="size-4" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label={t('shell.customize.moveDown', { command: label(id) })}
                      disabled={index === shown.length - 1}
                      onClick={() => {
                        reorder(id, 'down');
                        announce(t('shell.customize.movedDown', { command: label(id) }));
                      }}
                    >
                      <ChevronDown className="size-4" />
                    </Button>
                    <IconPicker commandId={id} />
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label={t('shell.customize.hide', { command: label(id) })}
                      onClick={() => {
                        hideButton(id);
                        announce(t('shell.customize.hidden', { command: label(id) }));
                      }}
                    >
                      <X className="size-4" />
                    </Button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section aria-label={t('shell.customize.availableHeading')} className="flex flex-col gap-1">
          <h3 className="text-muted-foreground text-xs font-medium">
            {t('shell.customize.availableHeading')}
          </h3>
          <ul className="flex flex-col">
            {availableCommands(shown).map((definition) => {
              const Icon = resolveIcon(undefined, definition.defaultIcon);
              const name = t(definition.labelKey);
              return (
                <li
                  key={definition.id}
                  className="hover:bg-accent flex items-center gap-2 rounded-md px-2 py-1"
                >
                  <Icon className="size-4 shrink-0" aria-hidden />
                  <span className="flex-1 text-sm">{name}</span>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={t('shell.customize.add', { command: name })}
                    onClick={() => {
                      addButton(definition.id);
                      announce(t('shell.customize.added', { command: name }));
                    }}
                  >
                    <Plus className="size-4" />
                  </Button>
                </li>
              );
            })}
          </ul>
        </section>

        <div className="flex items-center gap-2 border-t pt-3">
          {confirmReset ? (
            <>
              <span role="alert" className="text-sm">
                {t('shell.customize.resetConfirm')}
              </span>
              <Button
                variant="outline"
                size="sm"
                className="ml-auto"
                onClick={() => {
                  resetToDefault();
                  setConfirmReset(false);
                  announce(t('shell.customize.wasReset'));
                }}
              >
                {t('shell.customize.reset')}
              </Button>
              <Button variant="ghost" size="sm" onClick={() => setConfirmReset(false)}>
                {t('shell.customize.cancel')}
              </Button>
            </>
          ) : (
            <Button variant="outline" size="sm" onClick={() => setConfirmReset(true)}>
              <RotateCcw className="size-4" />
              {t('shell.customize.reset')}
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
