import { useCallback, useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { encodeWav } from './engine/wavEncoder';
import { createRecordingSession, type CapturedTake, type RecordingSession } from './engine/recordingSession';
import { recordIntoNewFile } from './recording/recordingApi';
import { InputAccessException, type InputAccessError } from './platform';
import { catalogKeys } from '@features/catalog/api';
import { appendColumn, emptyLivePeaks, type LivePeaks } from './engine/liveMeter';
import { useSessionLevels } from './hooks/useSessionLevels';
import { useElapsedSeconds } from './hooks/useElapsedSeconds';
import { useLivePeaks } from './hooks/useLivePeaks';
import { RecordSetupDialog } from './dialogs/RecordSetupDialog';
import { RecordingDialog, type CaptureStatus } from './dialogs/RecordingDialog';
import type { RecordConfig, RecordingError } from './recordConfig';

/**
 * Orchestrates the two-step recorder (spec 028 rework). Mounted only while the recorder is open, so
 * its lifecycle is a clean mount → acquire input (permission up front) → unmount → dispose. Step 1 is
 * the setup dialog (device + destination); step 2 is the recording dialog (idle until Record, footer
 * transport, stereo VU). The single `RecordingSession` is shared across both steps.
 */

const withWavExtension = (name: string): string => (/\.wav$/i.test(name) ? name : `${name}.wav`);

/** Rolling scrolling-waveform window length (columns) — one column per captured block (~85 ms). */
const LIVE_PEAKS_WINDOW = 480;

export function RecordFlow({ onClose }: Readonly<{ onClose: () => void }>) {
  const queryClient = useQueryClient();
  const sessionRef = useRef<RecordingSession | null>(null);
  const deviceIdRef = useRef<string | null>(null);
  const pendingTakeRef = useRef<CapturedTake | null>(null); // captured take, kept across an async save so a failed save can retry
  const peaksRef = useRef<LivePeaks>(emptyLivePeaks()); // rolling scrolling-waveform, fed by the capture tap

  const [step, setStep] = useState<'setup' | 'recording'>('setup');
  const [deviceId, setDeviceId] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [acquireError, setAcquireError] = useState<InputAccessError | null>(null);
  const [config, setConfig] = useState<RecordConfig | null>(null);
  const [captureStatus, setCaptureStatus] = useState<CaptureStatus>('idle');
  const [captured, setCaptured] = useState(false); // any audio recorded this session (enables Play/Save)
  const [isPlaying, setIsPlaying] = useState(false);
  const [saveError, setSaveError] = useState<RecordingError | null>(null);

  const level = useSessionLevels(sessionRef, ready);
  const elapsedSeconds = useElapsedSeconds(sessionRef, ready && captureStatus !== 'idle');
  const livePeaks = useLivePeaks(peaksRef, ready && step === 'recording');

  const acquire = useCallback(async (id: string | null) => {
    sessionRef.current?.dispose();
    sessionRef.current = null;
    setReady(false);
    setAcquireError(null);
    try {
      sessionRef.current = await createRecordingSession(id, {
        onFrame: (block) => {
          peaksRef.current = appendColumn(peaksRef.current, block, LIVE_PEAKS_WINDOW);
        },
      });
      setReady(true);
    } catch (err) {
      setAcquireError(err instanceof InputAccessException ? err.reason : 'unavailable');
    }
  }, []);

  // Release ALL input resources (mic stream + AudioContext + audio graph) immediately. Idempotent —
  // safe to call on save/exit and again from the unmount cleanup. Stops the meters (ready → false).
  const releaseInput = useCallback(() => {
    sessionRef.current?.dispose();
    sessionRef.current = null;
    setReady(false);
  }, []);

  // Acquire the input on mount (permission prompt up front); release on unmount.
  useEffect(() => {
    void acquire(deviceIdRef.current);
    return releaseInput;
  }, [acquire, releaseInput]);

  const handleDeviceChange = (id: string | null): void => {
    deviceIdRef.current = id;
    setDeviceId(id);
    void acquire(id);
  };

  const persist = async (take: CapturedTake): Promise<boolean> => {
    if (!config) return false;
    const blob = new Blob([encodeWav(take.channels, take.sampleRate)], { type: 'audio/wav' });
    try {
      const file = await recordIntoNewFile(config.folderId, blob, withWavExtension(config.fileName));
      // Refresh the browser panel so the saved file appears immediately (no stale-time wait).
      void queryClient.invalidateQueries({ queryKey: catalogKeys.contents(file.folderId) });
      return true;
    } catch {
      setSaveError('save-failed');
      return false;
    }
  };

  const handleSave = async (): Promise<void> => {
    // Assemble the take once, then release the mic + AudioContext IMMEDIATELY — the take bytes are
    // already in memory, so the (possibly long) upload must not keep the input open. The take is kept
    // in a ref so a failed save can be retried without the live session.
    if (!pendingTakeRef.current) {
      const session = sessionRef.current;
      if (!session || !captured) return;
      if (isPlaying) {
        session.stopPlay();
        setIsPlaying(false);
      }
      pendingTakeRef.current = session.stopCapture();
      releaseInput(); // release all input resources on Save (don't hold the mic during the upload)
      setCaptureStatus('paused'); // capture is stopped; stay put if the save fails
    }
    setSaveError(null);
    const ok = await persist(pendingTakeRef.current);
    if (ok) {
      pendingTakeRef.current = null;
      onClose();
    }
  };

  // Exit (Discard, Escape, or outside-click, and the setup-step Cancel): drop the take and release
  // all input resources at once — never wait for React's unmount to free the mic.
  const handleExit = useCallback(() => {
    pendingTakeRef.current = null;
    releaseInput();
    onClose();
  }, [onClose, releaseInput]);

  const handleRecord = (): void => {
    peaksRef.current = emptyLivePeaks(); // fresh waveform per take
    sessionRef.current?.beginCapture();
    setCaptureStatus('recording');
    setCaptured(true);
    setSaveError(null);
  };
  const handlePause = (): void => {
    sessionRef.current?.pause();
    setCaptureStatus('paused');
  };
  const handleResume = (): void => {
    sessionRef.current?.resume();
    setCaptureStatus('recording');
  };
  const handlePlay = (): void => {
    sessionRef.current?.play(() => setIsPlaying(false));
    setIsPlaying(true);
  };
  const handleStopPlay = (): void => {
    sessionRef.current?.stopPlay();
    setIsPlaying(false);
  };

  if (step === 'setup') {
    return (
      <RecordSetupDialog
        open
        onCancel={handleExit}
        level={level}
        deviceId={deviceId}
        onDeviceChange={handleDeviceChange}
        ready={ready}
        error={acquireError}
        onContinue={(next) => {
          setConfig(next);
          setStep('recording');
        }}
      />
    );
  }

  return (
    <RecordingDialog
      open
      fileName={config?.fileName ?? ''}
      level={level}
      peaks={livePeaks}
      elapsedSeconds={elapsedSeconds}
      status={captureStatus}
      hasCapture={captured}
      isPlaying={isPlaying}
      deviceId={deviceId}
      onDeviceChange={handleDeviceChange}
      error={saveError ?? acquireError}
      onRecord={handleRecord}
      onPause={handlePause}
      onResume={handleResume}
      onPlay={handlePlay}
      onStopPlay={handleStopPlay}
      onSave={() => void handleSave()}
      onDiscard={handleExit}
    />
  );
}
