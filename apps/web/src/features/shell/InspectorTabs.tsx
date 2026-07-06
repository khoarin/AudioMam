import { useTranslation } from 'react-i18next';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@components/ui/tabs';
import { PanelPlaceholder } from '@components/shell/PanelPlaceholder';
import { panelsInRegion } from './panelRegistry';

/**
 * The right-side inspector rendered as a **presentational** tab strip grouping the Effects, Info
 * (AM form), and Segment panels (per the mockup). Tabs only switch which placeholder shows — no
 * drag/regroup this sprint (that is S4). Each tab's body is the shared `PanelPlaceholder` (FR-005).
 */
export function InspectorTabs() {
  const { t } = useTranslation();
  const panels = panelsInRegion('right');
  const first = panels[0]?.id;

  return (
    <Tabs defaultValue={first} className="h-full min-h-0 gap-0">
      <TabsList aria-label={t('shell.inspector.label')} className="bg-muted m-2 mb-0">
        {panels.map((panel) => (
          <TabsTrigger key={panel.id} value={panel.id}>
            {t(panel.titleKey)}
          </TabsTrigger>
        ))}
      </TabsList>
      {panels.map((panel) => (
        <TabsContent key={panel.id} value={panel.id} className="min-h-0">
          <PanelPlaceholder titleKey={panel.titleKey} className="h-full" />
        </TabsContent>
      ))}
    </Tabs>
  );
}
