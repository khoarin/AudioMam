import { useTranslation } from 'react-i18next';
import { SEGMENT_COLORS, type SegmentColor } from '../engine/edl';
import { TooltipButton } from '../panels/TooltipButton';

/**
 * Resolve a palette-token color to its raw theme CSS variable (default ⇒ the base clip color). Uses
 * the raw `--clip-*` tokens (plain `:root`/`.dark` custom properties) so the swatches always render,
 * independent of the `@theme inline` `--color-clip-*` layer.
 */
function swatchColor(color: SegmentColor): string {
  return color === 'clip-default' ? 'var(--clip)' : `var(--${color})`;
}

export interface SegmentColorPickerProps {
  /** Currently applied color (for the active-state ring), if uniform across the selection. */
  value?: SegmentColor;
  onPick: (color: SegmentColor) => void;
}

/**
 * Fixed design-system segment-color palette (Sprint 18, US5, FR-016). Swatches only — never a
 * free-form hex picker (front-end constitution §XV) — so colors stay theme-correct in dark + light.
 */
export function SegmentColorPicker({ value, onPick }: Readonly<SegmentColorPickerProps>) {
  const { t } = useTranslation();
  return (
    <div aria-label={t('editor.segment.recolor')} className="flex flex-wrap gap-1">
      {SEGMENT_COLORS.map((color) => {
        const active = value === color;
        return (
          <TooltipButton
            key={color}
            label={t(`editor.segment.colorName.${color}`)}
            onClick={() => onPick(color)}
            className="size-5 rounded-full border border-border focus-visible:ring-ring focus-visible:ring-2 focus-visible:outline-none data-[active=true]:ring-primary data-[active=true]:ring-2"
            data-active={active}
            style={{ backgroundColor: swatchColor(color) }}
          >
            <span aria-hidden />
          </TooltipButton>
        );
      })}
    </div>
  );
}
