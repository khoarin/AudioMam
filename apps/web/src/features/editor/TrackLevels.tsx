import { useTranslation } from 'react-i18next';
import { LEVEL_MAX_DB, LEVEL_MIN_DB } from './engine/edlModel';
import { useEditorStore } from './editorStore';

/**
 * Per-track output/input level faders in dB (Sprint 17, feature 025, FR-015/FR-016). Output scales
 * the lane's playback contribution now; input is a stored default for recording (Sprint 19). Both
 * are undoable EDL state (never touch source media). Keyboard-operable range inputs, labelled per
 * lane for screen readers (FR-014).
 */
export function TrackLevels({ trackIndex, trackName }: Readonly<{ trackIndex: number; trackName: string }>) {
  const { t } = useTranslation();
  const track = useEditorStore((s) => s.edl.tracks.find((tr) => tr.index === trackIndex));
  const setOutput = useEditorStore((s) => s.setTrackOutputLevel);
  const setInput = useEditorStore((s) => s.setTrackInputLevel);

  const outputDb = track?.outputLevelDb ?? 0;
  const inputDb = track?.inputLevelDb ?? 0;

  const fader = (kind: 'output' | 'input', value: number, onChange: (db: number) => void) => (
    <label className="flex items-center gap-1 text-[10px]">
      <span className="text-muted-foreground w-3 shrink-0 font-mono uppercase" aria-hidden>
        {kind === 'output' ? 'O' : 'I'}
      </span>
      <input
        type="range"
        min={LEVEL_MIN_DB}
        max={LEVEL_MAX_DB}
        step={1}
        value={value}
        aria-label={t(`editor.track.${kind}Level`, { name: trackName })}
        onChange={(e) => onChange(Number(e.target.value))}
        className="accent-primary h-1 w-16"
      />
      <span className="text-muted-foreground w-9 shrink-0 text-right font-mono tabular-nums">
        {value > LEVEL_MIN_DB ? `${value > 0 ? '+' : ''}${value}` : '−∞'}
      </span>
    </label>
  );

  return (
    <div className="flex flex-col gap-0.5" data-slot="track-levels">
      {fader('output', outputDb, (db) => setOutput(trackIndex, db))}
      {fader('input', inputDb, (db) => setInput(trackIndex, db))}
    </div>
  );
}
