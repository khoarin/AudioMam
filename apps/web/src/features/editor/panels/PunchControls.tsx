import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useQueryClient } from '@tanstack/react-query';
import { Check, CornerDownLeft, CornerDownRight, Disc, Square, Target, X } from 'lucide-react';
import { cn } from '@lib/utils';
import { catalogKeys } from '@features/catalog/api';
import { useFeatureFlag } from '@features/featureFlags/useFeatureFlag';
import { DeviceSelect } from './DeviceSelect';
import { useEditorStore } from '../editorStore';
import { useTransportStore, type PunchStatus } from '../transportStore';
import { useSourceResolver } from '../hooks/useTransport';
import { createPunchSession, type PunchSession } from '../engine/punchSession';
import { getPlaybackEngine } from '../engine/playbackEngine';
import { encodeWav } from '../engine/wavEncoder';
import { LockedRegionError, regionHasLockedSegment } from '../engine/edl';
import { appendColumn, emptyLivePeaks } from '../engine/liveMeter';
import { computePeaks } from '../engine/waveform';
import { DEFAULT_PEAK_BUCKETS } from '../io/bringIn';
import { punchTakeFileName, savePunchTake } from '../recording/recordingApi';
import { registerPunchController } from '../recordingController';
import { registerPunchMonitor } from '../punchMonitor';
import { TooltipButton } from './TooltipButton';

/** Rolling live-waveform window (columns) — same scale as the 028 recorder's. */
const LIVE_PEAKS_WINDOW = 480;

/**
 * The NON-MODAL punch surface (Sprint 20, feature 030 — US1): Set In / Set Out at the playhead,
 * Arm punch, the punch record/stop transport, and the post-roll keep/discard bar. Non-modal by
 * design (plan Complexity #4): while a punch captures, the rest of the editor and the app shell
 * stay fully interactive (US3). The punch lifecycle state lives in `transportStore` (off the undo
 * stack); the ONLY undoable artifact is `editorStore.keepPunch` — and the keep flow is
 * import-then-commit, so a failed save never leaves a half-splice (FR-015, research §4).
 */
export function PunchControls() {
  const { t } = useTranslation();
  const { enabled } = useFeatureFlag('Editor');
  const queryClient = useQueryClient();
  const resolveSource = useSourceResolver();

  const edl = useEditorStore((s) => s.edl);
  const keepPunch = useEditorStore((s) => s.keepPunch);
  const setSourcePeaks = useEditorStore((s) => s.setSourcePeaks);
  const armedTrackIndex = useTransportStore((s) => s.armedTrackIndex);
  const punchInFrames = useTransportStore((s) => s.punchInFrames);
  const punchOutFrames = useTransportStore((s) => s.punchOutFrames);
  const punchStatus = useTransportStore((s) => s.punchStatus);
  const captureNotice = useTransportStore((s) => s.captureNotice);
  const setPunchIn = useTransportStore((s) => s.setPunchIn);
  const setPunchOut = useTransportStore((s) => s.setPunchOut);
  const armPunch = useTransportStore((s) => s.armPunch);
  const setPunchStatus = useTransportStore((s) => s.setPunchStatus);
  const setPlayhead = useTransportStore((s) => s.setPlayhead);

  /** i18n key of the current feedback message (error precedence over the status line). */
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  /** Input device for punch capture — null = the browser/OS default (FR-016, optional picker). */
  const [deviceId, setDeviceId] = useState<string | null>(null);
  const sessionRef = useRef<PunchSession | null>(null);

  // Release the capture graph if the surface unmounts mid-punch.
  useEffect(
    () => () => {
      sessionRef.current?.dispose();
      sessionRef.current = null;
    },
    [],
  );

  const region = useTransportStore.getState().punchRegion();
  const armed = armedTrackIndex !== null;
  const capturing = punchStatus === 'preroll' || punchStatus === 'recording' || punchStatus === 'postroll';

  const disposeSession = (): void => {
    sessionRef.current?.dispose();
    sessionRef.current = null;
    registerPunchMonitor(null); // the live waveform + VU feed ends with the ride
  };

  const onArmPunch = (): void => {
    setError(null);
    if (armPunch(edl)) return;
    // Distinguish the refusal for feedback: a locked overlap vs an invalid region (FR-006).
    if (armedTrackIndex !== null && region && regionHasLockedSegment(edl, armedTrackIndex, { inFrames: region.inFrames, endFrames: region.outFrames }))
      setError('editor.punch.lockedRefusal');
  };

  const onRecord = (): void => {
    const target = useTransportStore.getState().armedTrackIndex;
    const r = useTransportStore.getState().punchRegion();
    if (target === null || !r) return;
    setError(null);
    getPlaybackEngine().stop(); // the punch session owns playback for the ride (shared context)
    disposeSession();
    // Live-monitor feed: the capture tap grows a rolling peaks window (the region's live waveform)
    // and the session's levels drive the meter bridge's VU (spec 030 UX follow-up).
    const peaksRef = { current: emptyLivePeaks() };
    const session = createPunchSession(
      {
        edl: useEditorStore.getState().edl,
        armedTrackIndex: target,
        region: r,
        resolveSource,
        deviceId, // the picked input, or null = browser/OS default (Sprint-19 device model, FR-016)
        onFrame: (block) => {
          peaksRef.current = appendColumn(peaksRef.current, block, LIVE_PEAKS_WINDOW);
        },
      },
      {
        // The session's 'idle' (cancel) returns to the still-armed region; errors override below.
        onPhase: (phase) => setPunchStatus(phase === 'idle' ? 'armed' : (phase as PunchStatus)),
        onPositionFrames: setPlayhead,
        onError: (err) => {
          disposeSession();
          setPunchStatus('idle');
          setError(err instanceof LockedRegionError ? 'editor.punch.lockedRefusal' : 'editor.punch.failed');
        },
      },
    );
    sessionRef.current = session;
    registerPunchMonitor({ peaksRef, levels: () => session.levels() });
    void session.start();
  };

  const onStop = (): void => sessionRef.current?.stop();

  const onDiscard = (): void => {
    sessionRef.current?.discard();
    disposeSession();
    setError(null);
    setPunchStatus('armed'); // region + points retained for an immediate retry (FR-003)
  };

  const onKeep = async (): Promise<void> => {
    const take = sessionRef.current?.take();
    const target = useTransportStore.getState().armedTrackIndex;
    if (!take || target === null || busy) return;
    setBusy(true);
    setError(null);
    try {
      // Import-then-commit (research §4): the splice only happens once the file exists (FR-015).
      const wav = encodeWav(take.channels, take.sampleRate);
      const file = await savePunchTake(new Blob([wav as BlobPart], { type: 'audio/wav' }), punchTakeFileName());
      keepPunch({
        source: {
          id: file.id,
          durationMs: file.media?.durationMs ?? ((take.span.endFrames - take.span.inFrames) / take.sampleRate) * 1000,
          sampleRateHz: file.media?.sampleRateHz ?? take.sampleRate,
          name: file.name,
          format: file.media?.format,
          channels: file.media?.channels,
        },
        trackIndex: target,
        span: take.span,
        takeLengthFrames: take.channels[0]?.length ?? 0,
      });
      // The take's samples are already in memory — compute its waveform peaks directly (no decode
      // round-trip) so the spliced segment renders its waveform immediately.
      setSourcePeaks(file.id, computePeaks(take.channels, DEFAULT_PEAK_BUCKETS));
      void queryClient.invalidateQueries({ queryKey: catalogKeys.contents(file.folderId) });
      disposeSession();
      setPunchStatus('idle'); // the punch is complete; re-arm for the next one
    } catch (err) {
      // Report + stay in review so Keep can be retried, or the take discarded (FR-015).
      setError(err instanceof LockedRegionError ? 'editor.punch.lockedRefusal' : 'editor.punch.saveFailed');
    } finally {
      setBusy(false);
    }
  };

  if (!enabled) return null; // the whole surface is Editor-flag gated (FR-017)

  const btn =
    'grid size-8 place-items-center rounded bg-editor-surface-3 hover:bg-editor-surface-2 ' +
    'focus-visible:ring-ring focus-visible:ring-2 focus-visible:outline-none ' +
    'disabled:opacity-40 disabled:pointer-events-none';

  const statusKey: string | null =
    punchStatus === 'armed' || capturing || punchStatus === 'review' ? `editor.punch.status.${punchStatus}` : null;
  // Precedence: local error > capture-guard refusal notice (FR-011/012) > lifecycle status.
  const noticeKey = error ?? captureNotice;
  const messageKey = noticeKey ?? statusKey;
  const message = messageKey ? t(messageKey) : null;

  return (
    <div className="flex items-center gap-1" data-slot="punch-controls">
      <span aria-hidden className="bg-border mx-1 h-5 w-px" />

      {/* Optional input-device picker (FR-016) — shown once a lane is armed; the device is fixed
          for the duration of a ride, so it locks while capturing/reviewing. */}
      {armed && (
        <div className="w-40 shrink-0">
          <DeviceSelect deviceId={deviceId} onChange={setDeviceId} disabled={capturing || punchStatus === 'review'} />
        </div>
      )}

      <TooltipButton
        label={t('editor.punch.setIn')}
        shortcut="I"
        className={btn}
        disabled={!armed || capturing || punchStatus === 'review'}
        onClick={() => setPunchIn()}
      >
        <CornerDownRight className="size-4" aria-hidden />
      </TooltipButton>
      <TooltipButton
        label={t('editor.punch.setOut')}
        shortcut="O"
        className={btn}
        disabled={!armed || capturing || punchStatus === 'review'}
        onClick={() => setPunchOut()}
      >
        <CornerDownLeft className="size-4" aria-hidden />
      </TooltipButton>

      {punchStatus === 'idle' && (
        <TooltipButton
          label={t('editor.punch.arm')}
          shortcut="P"
          className={btn}
          disabled={!armed || region === null || punchInFrames === null || punchOutFrames === null}
          onClick={onArmPunch}
        >
          <Target className="size-4" aria-hidden />
        </TooltipButton>
      )}

      {punchStatus === 'armed' && (
        <TooltipButton
          label={t('editor.punch.record')}
          shortcut="Shift+R"
          className={cn(btn, 'text-state-record')}
          onClick={onRecord}
        >
          <Disc className="size-4" aria-hidden />
        </TooltipButton>
      )}

      {capturing && (
        <TooltipButton label={t('editor.punch.stop')} shortcut="Shift+R" className={btn} onClick={onStop}>
          <Square className="size-4" aria-hidden />
        </TooltipButton>
      )}

      {punchStatus === 'review' && (
        <>
          <TooltipButton
            label={t('editor.punch.keep')}
            className={cn(btn, 'w-auto gap-1 px-2 text-xs')}
            disabled={busy}
            onClick={() => void onKeep()}
          >
            <Check className="size-3.5" aria-hidden />
            {t('editor.punch.keep')}
          </TooltipButton>
          <TooltipButton
            label={t('editor.punch.discard')}
            className={cn(btn, 'w-auto gap-1 px-2 text-xs')}
            disabled={busy}
            onClick={onDiscard}
          >
            <X className="size-3.5" aria-hidden />
            {t('editor.punch.discard')}
          </TooltipButton>
        </>
      )}

      {message && (
        <span
          role="status"
          className={cn('ml-1 truncate text-xs', noticeKey ? 'text-state-record' : 'text-muted-foreground', punchStatus === 'recording' && !noticeKey && 'text-state-record')}
        >
          {message}
        </span>
      )}
      <PunchShortcutBridge onRecord={onRecord} onStop={onStop} />
    </div>
  );
}

/**
 * Registers the punch record/stop toggle with the shortcut controller registry (like the 028
 * record-dialog controller) so `Shift+R` — and the one-gesture sentence re-record (US2) — reach
 * this mounted surface. Reads the punch status FRESH from the store at call time: re-record arms
 * and starts synchronously, before React re-renders (spec 030, FR-008).
 */
function PunchShortcutBridge({ onRecord, onStop }: Readonly<{ onRecord: () => void; onStop: () => void }>) {
  useEffect(() => {
    registerPunchController({
      toggleRecord: () => {
        const status = useTransportStore.getState().punchStatus;
        if (status === 'preroll' || status === 'recording' || status === 'postroll') onStop();
        else if (status === 'armed') onRecord();
      },
    });
    return () => registerPunchController(null);
  }, [onRecord, onStop]);
  return null;
}
