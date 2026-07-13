import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronFirst, ChevronLast, Combine, Copy, Disc, Flag, Loader2, Lock, LockOpen, Scissors, SplitSquareHorizontal, Trash2, Volume1 } from 'lucide-react';
import { useEditorStore } from '../editorStore';
import { useSelectionStore } from '../selectionStore';
import { useClipboardStore } from '../clipboardStore';
import { useTransport } from '../hooks/useTransport';
import { PREVIEW_WINDOW_SECONDS, headTailRange } from '../engine/headTailPreview';
import { findSegment, segmentLength, type SegmentColor } from '../engine/edl';
import { startPunchRerecord } from '../punchRerecord';
import { mergeSelectionRefs } from '../io/mergeEdit';
import { CrossfadeControls } from './CrossfadeControls';
import { ProcessingControls } from './ProcessingControls';
import { SegmentColorPicker } from '../timeline/SegmentColorPicker';
import { SegmentRenameField } from '../timeline/SegmentRenameField';
import { TooltipButton } from './TooltipButton';
import { MOD_KEY } from '../platform';

export interface SegmentActionsProps {
  /**
   * Decoded samples for a source, used by trim-silence (Sprint 18, US3) and by normalize / the
   * time-stretch pre-compute (Sprint 21). Supplied by the editor from its decoded-samples cache;
   * omit to hide the sample-consuming actions (e.g. before any source is decoded).
   */
  getSamples?: (sourceFileId: string) => { channels: readonly Float32Array[] } | null;
  /** Async warm-up decoding sources into the cache before a sample-consuming action runs (Sprint 21). */
  warmSamples?: (sourceFileIds: readonly string[]) => Promise<void>;
}

/**
 * Per-selection editing action surface for the editor (Sprint 18). Wires the segment-editing store
 * actions (cut/copy/paste/delete/split/trim/lock/rename/recolor) — the pointer equivalent of the
 * keyboard shortcuts. Theme-token-driven, keyboard-operable, screen-reader labeled. Hidden when the
 * selection is empty (nothing to act on).
 */
export function SegmentActions({ getSamples, warmSamples }: Readonly<SegmentActionsProps>) {
  const { t } = useTranslation();
  const [mergePending, setMergePending] = useState(false);
  const [mergeNotice, setMergeNotice] = useState<string | null>(null);
  const selected = useSelectionStore((s) => s.selected);
  const edl = useEditorStore((s) => s.edl);
  const hasClipboard = useClipboardStore((s) => s.payload !== null);
  const { playRange } = useTransport();
  const store = useEditorStore.getState();

  if (selected.length === 0) return null;

  const segments = selected.map((ref) => findSegment(edl, ref)).filter((s) => s !== undefined);
  const allLocked = segments.length > 0 && segments.every((s) => s!.locked === true);
  const single = selected.length === 1 ? selected[0] : null;
  const singleSeg = single ? findSegment(edl, single) : undefined;
  const uniformColor = segments.every((s) => s!.color === segments[0]!.color) ? segments[0]!.color : undefined;

  const previewWindow = Math.round(PREVIEW_WINDOW_SECONDS * edl.timeline.sampleRate);
  const preview = (edge: 'head' | 'tail'): void => {
    if (!singleSeg) return;
    const range = headTailRange(singleSeg, edge, previewWindow);
    playRange(range.startFrames, range.endFrames);
  };

  const btn =
    'inline-flex items-center gap-1 rounded-md border border-border px-2 py-1 text-xs hover:bg-accent focus-visible:ring-ring focus-visible:ring-2 focus-visible:outline-none disabled:opacity-40';

  return (
    <div role="toolbar" aria-label={t('editor.segment.rename')} className="flex flex-wrap items-center gap-1">
      <TooltipButton label={t('editor.segment.copy')} shortcut={`${MOD_KEY}+C`} className={btn} onClick={() => store.copySelection()}>
        <Copy aria-hidden className="size-3.5" /> {t('editor.segment.copy')}
      </TooltipButton>
      <TooltipButton label={t('editor.segment.cut')} shortcut={`${MOD_KEY}+X`} className={btn} disabled={allLocked} onClick={() => store.cutSelection()}>
        <Scissors aria-hidden className="size-3.5" /> {t('editor.segment.cut')}
      </TooltipButton>
      <TooltipButton label={t('editor.segment.paste')} shortcut={`${MOD_KEY}+V`} className={btn} disabled={!hasClipboard} onClick={() => store.paste()}>
        {t('editor.segment.paste')}
      </TooltipButton>
      <TooltipButton label={t('editor.segment.delete')} shortcut="Del" className={btn} disabled={allLocked} onClick={() => store.deleteSelection()}>
        <Trash2 aria-hidden className="size-3.5" /> {t('editor.segment.delete')}
      </TooltipButton>
      <TooltipButton label={t('editor.segment.split')} shortcut={`${MOD_KEY}+K`} className={btn} onClick={() => store.splitAtPlayhead()}>
        <SplitSquareHorizontal aria-hidden className="size-3.5" /> {t('editor.segment.split')}
      </TooltipButton>
      <TooltipButton label={t('editor.recording.marker')} shortcut="M" className={btn} disabled={allLocked} onClick={() => store.dropMarkerAtPlayhead()}>
        <Flag aria-hidden className="size-3.5" /> {t('editor.recording.marker')}
      </TooltipButton>
      {single && singleSeg && (
        <>
          <TooltipButton label={t('editor.recording.previewHead')} className={btn} onClick={() => preview('head')}>
            <ChevronFirst aria-hidden className="size-3.5" /> {t('editor.recording.previewHead')}
          </TooltipButton>
          <TooltipButton label={t('editor.recording.previewTail')} className={btn} onClick={() => preview('tail')}>
            <ChevronLast aria-hidden className="size-3.5" /> {t('editor.recording.previewTail')}
          </TooltipButton>
          {/* Sentence re-record (spec 030, US2): one gesture — auto-arms this segment's track and
              punches its span; disabled while the segment is locked (FR-006/FR-009). */}
          <TooltipButton
            label={t('editor.punch.rerecord')}
            className={btn}
            disabled={singleSeg.locked === true}
            onClick={() =>
              startPunchRerecord(
                single.trackIndex,
                singleSeg.positionFrames,
                singleSeg.positionFrames + segmentLength(singleSeg),
              )
            }
          >
            <Disc aria-hidden className="size-3.5" /> {t('editor.punch.rerecord')}
          </TooltipButton>
        </>
      )}
      {getSamples && (
        <TooltipButton label={t('editor.segment.trimSilence')} className={btn} disabled={allLocked} onClick={() => store.trimSilenceSelection(getSamples)}>
          <Volume1 aria-hidden className="size-3.5" /> {t('editor.segment.trimSilence')}
        </TooltipButton>
      )}
      {/* Merge (Sprint 22 US2): flatten the selection into ONE asset-backed segment — a render +
          upload round-trip; failure leaves the timeline unchanged (FR-016). Needs ≥ 2 members. */}
      {selected.length >= 2 && (
        <TooltipButton
          label={t('editor.merge.action')}
          className={btn}
          disabled={allLocked || mergePending}
          onClick={() => {
            setMergePending(true);
            setMergeNotice(null);
            void mergeSelectionRefs(selected)
              .then((outcome) => {
                if (outcome === 'refused') setMergeNotice(t('editor.merge.refused'));
                else if (outcome === 'failed') setMergeNotice(t('editor.merge.failed'));
              })
              .finally(() => setMergePending(false));
          }}
        >
          {mergePending ? <Loader2 aria-hidden className="size-3.5 animate-spin" /> : <Combine aria-hidden className="size-3.5" />}
          {mergePending ? t('editor.merge.pending') : t('editor.merge.action')}
        </TooltipButton>
      )}
      <output aria-live="polite" className="text-destructive text-xs">
        {mergeNotice}
      </output>
      <TooltipButton
        label={allLocked ? t('editor.segment.unlock') : t('editor.segment.lock')}
        className={btn}
        onClick={() => store.setSelectionLocked(!allLocked)}
      >
        {allLocked ? <LockOpen aria-hidden className="size-3.5" /> : <Lock aria-hidden className="size-3.5" />}
        {allLocked ? t('editor.segment.unlock') : t('editor.segment.lock')}
      </TooltipButton>
      {!allLocked && (
        <SegmentColorPicker
          value={uniformColor as SegmentColor | undefined}
          onPick={(color) => store.recolorSelection(color)}
        />
      )}
      {single && singleSeg && !singleSeg.locked && (
        <SegmentRenameField
          value={singleSeg.name ?? ''}
          onRename={(name) => store.renameSegment(single.trackIndex, single.segmentId, name)}
        />
      )}
      {/* Level & time processing (Sprint 21): gain / normalize / pan / volume / fades / stretch. */}
      <ProcessingControls
        selected={selected}
        single={single}
        singleSeg={singleSeg}
        allLocked={allLocked}
        sampleRate={edl.timeline.sampleRate}
        getSamples={getSamples}
        warmSamples={warmSamples}
        selectionSourceIds={[...new Set(segments.map((s) => s!.sourceFileId))]}
      />
      {/* Crossfade with the previous segment (Sprint 22 US1): create / duration / curve / remove. */}
      <CrossfadeControls
        single={single}
        singleSeg={singleSeg}
        allLocked={allLocked}
        sampleRate={edl.timeline.sampleRate}
      />
    </div>
  );
}
