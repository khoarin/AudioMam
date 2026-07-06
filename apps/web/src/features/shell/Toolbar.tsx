import { useTranslation } from 'react-i18next';
import { Circle, MousePointer2, Play, Scissors, Settings2, Square } from 'lucide-react';
import { cn } from '@lib/utils';
import { Button } from '@components/ui/button';
import { InertControl } from '@components/editor/InertControl';
import { useFeatureFlag } from '@features/featureFlags/useFeatureFlag';
import { useToolbarStore } from './toolbarStore';
import { useCustomizeStore } from './customizeStore';
import { command as findCommand } from './commandRegistry';
import { resolveIcon } from './iconRegistry';
import { CustomizeToolbar } from './CustomizeToolbar';

const TOOLBAR_CLASS =
  'border-border bg-muted flex h-9 shrink-0 items-center gap-1 border-b px-3';

/**
 * The Sprint 2 inert toolbar — the flag-off fallback (zero regression, FR-013). Controls are inert
 * placeholders; real transport/tools and customization arrive with the `ToolbarCustomization` flag.
 */
function InertToolbar() {
  const { t } = useTranslation();
  const tools = [
    { key: 'play', Icon: Play, label: t('shell.toolbar.play') },
    { key: 'stop', Icon: Square, label: t('shell.toolbar.stop') },
    { key: 'record', Icon: Circle, label: t('shell.toolbar.record'), tone: 'text-state-record' },
    { key: 'select', Icon: MousePointer2, label: t('shell.toolbar.select') },
    { key: 'cut', Icon: Scissors, label: t('shell.toolbar.cut') },
  ] as const;

  return (
    <div role="toolbar" aria-label={t('shell.toolbar.label')} data-slot="toolbar" className={TOOLBAR_CLASS}>
      {tools.map(({ key, Icon, label, ...rest }) => (
        <InertControl
          key={key}
          aria-label={label}
          className={cn('hover:bg-accent text-muted-foreground size-7', 'tone' in rest ? rest.tone : undefined)}
        >
          <Icon className="size-4" />
        </InertControl>
      ))}
    </div>
  );
}

/**
 * The Sprint 6 **customizable** toolbar (FR-001–006/010). Renders the user's `toolbarStore` buttons in
 * order — each with its effective icon (override ?? default); `placeholder` commands stay disabled via
 * `InertControl` (FR-010/Q4) — plus an explicit, keyboard-reachable "Customize toolbar" affordance that
 * opens the shared customize dialog (FR-005).
 */
function CustomizableToolbar() {
  const { t } = useTranslation();
  const shown = useToolbarStore((state) => state.shown);
  const iconOverrides = useToolbarStore((state) => state.iconOverrides);
  const openCustomize = useCustomizeStore((state) => state.setOpen);

  return (
    <div role="toolbar" aria-label={t('shell.toolbar.label')} data-slot="toolbar" className={TOOLBAR_CLASS}>
      {shown.map((id) => {
        const definition = findCommand(id);
        if (!definition) return null;
        const Icon = resolveIcon(iconOverrides[id], definition.defaultIcon);
        const label = t(definition.labelKey);
        // Placeholder commands render disabled/non-interactive (FR-010/Q4).
        return definition.kind === 'placeholder' ? (
          <InertControl key={id} aria-label={label} className="hover:bg-accent text-muted-foreground size-7">
            <Icon className="size-4" />
          </InertControl>
        ) : (
          <Button
            key={id}
            variant="ghost"
            size="icon-sm"
            aria-label={label}
            className="text-muted-foreground size-7"
            onClick={() => definition.action === 'customize-toolbar' && openCustomize(true)}
          >
            <Icon className="size-4" />
          </Button>
        );
      })}

      <Button
        variant="ghost"
        size="icon-sm"
        aria-label={t('shell.customize.open')}
        className="text-muted-foreground ml-auto size-7"
        onClick={() => openCustomize(true)}
      >
        <Settings2 className="size-4" />
      </Button>

      <CustomizeToolbar />
    </div>
  );
}

/**
 * The toolbar row (tier 2 of the two-tier header). Gated by the `ToolbarCustomization` flag: off ⇒ the
 * Sprint 2 inert toolbar (no regression); on ⇒ the customizable, persisted toolbar (Sprint 6).
 */
export function Toolbar() {
  const { enabled } = useFeatureFlag('ToolbarCustomization');
  return enabled ? <CustomizableToolbar /> : <InertToolbar />;
}
