import { useTranslation } from 'react-i18next';
import { Folder } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@components/ui/card';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@components/ui/dropdown-menu';
import { List, ListEmpty, ListItem } from '@components/ui/list';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@components/ui/tabs';
import { Tooltip, TooltipContent, TooltipTrigger } from '@components/ui/tooltip';
import { Field } from '@components/Field';

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-2" aria-label={title}>
      <h3 className="text-muted-foreground text-xs font-medium tracking-wide uppercase">{title}</h3>
      <div className="flex flex-wrap items-start gap-3">{children}</div>
    </section>
  );
}

/** One copy of every shared-component category, in its relevant states. */
function Specimens() {
  const { t } = useTranslation();
  return (
    <div className="flex flex-col gap-5">
      <Section title={t('showcase.buttons')}>
        <Button>Default</Button>
        <Button variant="outline">Outline</Button>
        <Button variant="secondary">Secondary</Button>
        <Button variant="ghost">Ghost</Button>
        <Button variant="destructive">Destructive</Button>
        <Button disabled>Disabled</Button>
        <Button size="icon" aria-label="Folder">
          <Folder />
        </Button>
      </Section>

      <Section title={t('showcase.inputs')}>
        <Field label={t('showcase.inputs')} help={t('showcase.emptyList')} />
        <Field label={t('showcase.inputs')} error={t('status.error')} />
      </Section>

      <Section title={t('showcase.panels')}>
        <Card className="w-48">
          <CardHeader>
            <CardTitle>{t('showcase.panels')}</CardTitle>
          </CardHeader>
          <CardContent className="text-muted-foreground">{t('showcase.emptyList')}</CardContent>
        </Card>
      </Section>

      <Section title={t('showcase.lists')}>
        <List className="w-48">
          <ListItem active>{t('nav.library')}</ListItem>
          <ListItem>{t('nav.folders')}</ListItem>
        </List>
        <List className="w-48">
          <ListEmpty>{t('showcase.emptyList')}</ListEmpty>
        </List>
      </Section>

      <Section title={t('showcase.dialogs')}>
        <Dialog>
          <DialogTrigger asChild>
            <Button variant="outline">{t('showcase.dialogs')}</Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{t('showcase.dialogs')}</DialogTitle>
            </DialogHeader>
            <p className="text-muted-foreground text-sm">{t('showcase.emptyList')}</p>
          </DialogContent>
        </Dialog>
      </Section>

      <Section title={t('showcase.notifications')}>
        <Button variant="outline" onClick={() => toast.success(t('status.success'))}>
          {t('status.success')}
        </Button>
        <Button variant="outline" onClick={() => toast.warning(t('status.warning'))}>
          {t('status.warning')}
        </Button>
        <Button variant="outline" onClick={() => toast.error(t('status.error'))}>
          {t('status.error')}
        </Button>
        <Button variant="outline" onClick={() => toast.info(t('status.info'))}>
          {t('status.info')}
        </Button>
      </Section>

      <Section title={t('showcase.tabs')}>
        <Tabs defaultValue="a" className="w-48">
          <TabsList>
            <TabsTrigger value="a">A</TabsTrigger>
            <TabsTrigger value="b">B</TabsTrigger>
          </TabsList>
          <TabsContent value="a" className="pt-2 text-sm">
            {t('nav.library')}
          </TabsContent>
          <TabsContent value="b" className="pt-2 text-sm">
            {t('nav.folders')}
          </TabsContent>
        </Tabs>
      </Section>

      <Section title={t('showcase.menus')}>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline">{t('showcase.menus')}</Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent>
            <DropdownMenuItem>{t('nav.folders')}</DropdownMenuItem>
            <DropdownMenuItem>{t('nav.settings')}</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </Section>

      <Section title={t('showcase.tooltips')}>
        <Tooltip>
          <TooltipTrigger asChild>
            <Button variant="ghost">{t('showcase.tooltips')}</Button>
          </TooltipTrigger>
          <TooltipContent>{t('showcase.emptyList')}</TooltipContent>
        </Tooltip>
      </Section>
    </div>
  );
}

/**
 * Component gallery (US3b) — every shared component in its states, shown in BOTH themes side by side
 * (nested `data-theme` sub-trees), doubling as the library's living documentation (FR-015).
 */
export function ComponentGallery() {
  const { t } = useTranslation();
  return (
    <section className="flex flex-col gap-4">
      <h2 className="text-xl font-semibold">{t('showcase.title')}</h2>
      <div className="grid gap-4 lg:grid-cols-2">
        <div
          data-theme="light"
          data-testid="gallery-light"
          className="bg-background text-foreground border-border rounded-lg border p-4"
        >
          <Specimens />
        </div>
        <div
          data-theme="dark"
          data-testid="gallery-dark"
          className="bg-background text-foreground border-border rounded-lg border p-4"
        >
          <Specimens />
        </div>
      </div>
    </section>
  );
}
