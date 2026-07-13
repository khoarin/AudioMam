import type { MeterReading } from '@features/editor/mockEditorContent';

/** A single level meter. The green→amber→red scale (meter-low/mid/high) is the justified
 *  functional gradient exception of §XV.a. Purely presentational: at rest it shows a static
 *  reading; during a punch capture the meter bridge drives it with live input levels (spec 030). */
export function LevelMeter({ reading, label }: { reading: MeterReading; label: string }) {
  const pct = Math.max(0, Math.min(100, Math.round(reading.level * 100)));

  return (
    <div
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={pct}
      data-slot="level-meter"
      className="relative h-32 w-3 overflow-hidden rounded-sm bg-editor-surface-3 ring-1 ring-inset ring-border"
    >
      <div aria-hidden className="absolute inset-0 flex flex-col">
        <div className="h-1/6 bg-meter-high/25" />
        <div className="h-1/4 bg-meter-mid/25" />
        <div className="flex-1 bg-meter-low/20" />
      </div>
      <div
        aria-hidden
        style={{ height: `${pct}%` }}
        className="absolute inset-x-0 bottom-0 bg-meter-low"
      />
    </div>
  );
}
