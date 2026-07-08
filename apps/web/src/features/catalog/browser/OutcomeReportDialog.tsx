import { useTranslation } from 'react-i18next';
import { CheckCircle2, XCircle } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@components/ui/dialog';
import { Button } from '@components/ui/button';

export interface OperationOutcome {
  readonly name: string;
  readonly ok: boolean;
  readonly message: string;
}

/**
 * Per-file outcome report for multi-file operations (Sprint 10, feature 017 FR-004/FR-010): after
 * a move/delete over a selection, every file's result — done or blocked with its localized reason —
 * is presented in one deterministic list, so the user is never left guessing which files ended up
 * where (spec edge case).
 */
export function OutcomeReportDialog({
  open,
  onOpenChange,
  title,
  outcomes,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  outcomes: readonly OperationOutcome[];
}) {
  const { t } = useTranslation();

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{t('catalog.browser.outcome.description')}</DialogDescription>
        </DialogHeader>
        <ul className="max-h-72 list-none overflow-auto text-sm">
          {outcomes.map((outcome) => (
            <li
              key={outcome.name}
              className="border-border flex items-center gap-2 border-b px-1 py-1.5 last:border-b-0"
            >
              {outcome.ok ? (
                <CheckCircle2 aria-hidden className="size-4 shrink-0 text-emerald-600" />
              ) : (
                <XCircle aria-hidden className="text-destructive size-4 shrink-0" />
              )}
              <span className="min-w-0 flex-1 truncate" title={outcome.name}>
                {outcome.name}
              </span>
              <span className="text-muted-foreground shrink-0 text-xs">{outcome.message}</span>
            </li>
          ))}
        </ul>
        <DialogFooter>
          <Button type="button" onClick={() => onOpenChange(false)}>
            {t('catalog.browser.outcome.close')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
