/** Platform helpers for the editor (Sprint 18). Keyboard-shortcut hints differ on Apple platforms. */

/** True on Apple platforms, where the primary modifier is ⌘ rather than Ctrl. */
export const isMac =
  typeof navigator !== 'undefined' && /Mac|iPhone|iPad|iPod/.test(navigator.platform || navigator.userAgent);

/** The platform primary-modifier symbol shown in shortcut hints (e.g. `${MOD_KEY}+C`). */
export const MOD_KEY = isMac ? '⌘' : 'Ctrl';

// ── Recording input-device access (Sprint 19, feature 027) ───────────────────────────────────────

/** Why input capture could not start — mapped to a localized message by the UI (FR-019). */
export type InputAccessError = 'denied' | 'no-device' | 'insecure-context' | 'unavailable';

/** Thrown by {@link requestInput} when microphone/line-in access cannot be obtained. */
export class InputAccessException extends Error {
  readonly reason: InputAccessError;

  constructor(reason: InputAccessError) {
    super(`Audio input access failed: ${reason}`);
    this.name = 'InputAccessException';
    this.reason = reason;
  }
}

/** Classify a `getUserMedia` rejection into a stable {@link InputAccessError} (pure; unit-tested). */
export function mapInputError(err: unknown): InputAccessError {
  const name = (err as { name?: string } | null)?.name;
  if (name === 'NotAllowedError' || name === 'SecurityError' || name === 'PermissionDeniedError') return 'denied';
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError' || name === 'OverconstrainedError') return 'no-device';
  return 'unavailable';
}

/**
 * Request an audio input stream, optionally from a specific device (FR-019). Requires a secure
 * context (HTTPS/localhost). Throws {@link InputAccessException} with a classified reason so the
 * editor can fail gracefully (denied/no-device/insecure/unavailable) while staying usable.
 */
export async function requestInput(deviceId?: string | null): Promise<MediaStream> {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia)
    throw new InputAccessException('unavailable');
  if (typeof window !== 'undefined' && window.isSecureContext === false)
    throw new InputAccessException('insecure-context');
  try {
    return await navigator.mediaDevices.getUserMedia({
      audio: deviceId ? { deviceId: { exact: deviceId } } : true,
    });
  } catch (err) {
    throw new InputAccessException(mapInputError(err));
  }
}

/** A selectable audio input device for the optional device picker (FR-019). */
export interface InputDeviceOption {
  deviceId: string;
  label: string;
}

/** Enumerate audio input devices for the optional picker; empty when unavailable/unpermitted. */
export async function listInputDevices(): Promise<InputDeviceOption[]> {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.enumerateDevices) return [];
  const devices = await navigator.mediaDevices.enumerateDevices();
  return devices
    .filter((d) => d.kind === 'audioinput')
    .map((d) => ({ deviceId: d.deviceId, label: d.label || 'Microphone' }));
}
