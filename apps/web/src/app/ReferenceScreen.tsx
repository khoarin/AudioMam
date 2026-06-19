import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Button } from '@components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@components/ui/card';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@components/ui/dialog';
import { List, ListItem } from '@components/ui/list';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@components/ui/tabs';
import { Field } from '@components/Field';
import { AppShell } from './AppShell';

/**
 * App-shell reference screen (US3a) — a realistic screen built ONLY from shared components and
 * tokens (no one-off styling), proving the foundation composes and theming applies uniformly.
 */
export function ReferenceScreen() {
  const { t } = useTranslation();
  return (
    <AppShell>
      <div className="flex flex-col gap-6">
        <div className="flex items-center justify-between">
          <h1 className="text-xl font-semibold">{t('showcase.reference')}</h1>
          <Dialog>
            <DialogTrigger asChild>
              <Button>{t('showcase.dialogs')}</Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>{t('showcase.dialogs')}</DialogTitle>
              </DialogHeader>
              <Field label={t('showcase.inputs')} help={t('showcase.emptyList')} />
            </DialogContent>
          </Dialog>
        </div>

        <Tabs defaultValue="panels">
          <TabsList>
            <TabsTrigger value="panels">{t('showcase.panels')}</TabsTrigger>
            <TabsTrigger value="lists">{t('showcase.lists')}</TabsTrigger>
          </TabsList>
          <TabsContent value="panels" className="pt-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Card>
                <CardHeader>
                  <CardTitle>{t('nav.library')}</CardTitle>
                </CardHeader>
                <CardContent className="text-muted-foreground">
                  {t('showcase.emptyList')}
                </CardContent>
              </Card>
              <Card>
                <CardHeader>
                  <CardTitle>{t('nav.folders')}</CardTitle>
                </CardHeader>
                <CardContent className="flex gap-2">
                  <Button variant="default" onClick={() => toast.success(t('status.success'))}>
                    {t('status.success')}
                  </Button>
                  <Button variant="outline" onClick={() => toast.error(t('status.error'))}>
                    {t('status.error')}
                  </Button>
                </CardContent>
              </Card>
            </div>
          </TabsContent>
          <TabsContent value="lists" className="pt-4">
            <List>
              <ListItem active>{t('nav.library')}</ListItem>
              <ListItem>{t('nav.folders')}</ListItem>
              <ListItem>{t('nav.search')}</ListItem>
            </List>
          </TabsContent>
        </Tabs>
      </div>
    </AppShell>
  );
}
