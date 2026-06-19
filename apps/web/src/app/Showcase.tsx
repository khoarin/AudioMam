import { useTranslation } from 'react-i18next';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@components/ui/tabs';
import { ThemeToggle } from '@features/theme/ThemeToggle';
import { ReferenceScreen } from './ReferenceScreen';
import { ComponentGallery } from './ComponentGallery';

/**
 * Demonstration surface (reference screen + component gallery), gated behind the
 * `VITE_FEATURE_UI_SHOWCASE` flag (see showcaseFlag.ts) so it never disrupts the Sprint 0 flow.
 */
export function Showcase() {
  const { t } = useTranslation();
  return (
    <Tabs defaultValue="reference" className="bg-background text-foreground min-h-screen gap-0">
      <div className="border-border flex items-center justify-between border-b px-4 py-2">
        <TabsList>
          <TabsTrigger value="reference">{t('showcase.reference')}</TabsTrigger>
          <TabsTrigger value="gallery">{t('showcase.title')}</TabsTrigger>
        </TabsList>
        <ThemeToggle />
      </div>
      <TabsContent value="reference">
        <ReferenceScreen />
      </TabsContent>
      <TabsContent value="gallery">
        <div className="p-6">
          <ComponentGallery />
        </div>
      </TabsContent>
    </Tabs>
  );
}
