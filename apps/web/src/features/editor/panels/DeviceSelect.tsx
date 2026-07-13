import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Mic } from 'lucide-react';
import { type InputDeviceOption, listInputDevices } from '../platform';

/**
 * Controlled input-device selector (spec 028 rework). Enumerates audio inputs (labels appear once
 * permission is granted) and reports the choice up. Used in both the setup and recording dialogs.
 */
export function DeviceSelect({
  deviceId,
  onChange,
  disabled,
  refreshKey,
}: Readonly<{
  deviceId: string | null;
  onChange: (deviceId: string | null) => void;
  disabled?: boolean;
  /** Change this to re-enumerate — e.g. once permission is granted, when device labels appear. */
  refreshKey?: unknown;
}>) {
  const { t } = useTranslation();
  const [devices, setDevices] = useState<InputDeviceOption[]>([]);

  useEffect(() => {
    let active = true;
    const enumerate = (): void => {
      listInputDevices()
        .then((list) => active && setDevices(list))
        .catch(() => {
          /* enumeration unavailable/denied — the default device still works */
        });
    };
    enumerate();
    // Re-enumerate when the device set changes (plug/unplug) so the list stays current.
    const md = typeof navigator !== 'undefined' ? navigator.mediaDevices : undefined;
    md?.addEventListener?.('devicechange', enumerate);
    return () => {
      active = false;
      md?.removeEventListener?.('devicechange', enumerate);
    };
  }, [refreshKey]);

  return (
    <label className="text-editor-text-1 flex items-center gap-1.5 text-xs">
      <Mic className="size-3.5 shrink-0" aria-hidden />
      <span className="sr-only">{t('editor.recording.device')}</span>
      <select
        aria-label={t('editor.recording.device')}
        value={deviceId ?? ''}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value || null)}
        className="bg-editor-surface-3 focus-visible:ring-ring min-w-0 flex-1 rounded px-1.5 py-1 text-xs focus-visible:ring-2 focus-visible:outline-none disabled:opacity-50"
      >
        <option value="">{t('editor.recording.deviceDefault')}</option>
        {devices.map((d) => (
          <option key={d.deviceId} value={d.deviceId}>
            {d.label}
          </option>
        ))}
      </select>
    </label>
  );
}
