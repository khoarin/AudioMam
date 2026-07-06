import {
  Play,
  Square,
  Circle,
  MousePointer2,
  Scissors,
  Save,
  Download,
  Undo2,
  Redo2,
  SlidersHorizontal,
  Settings2,
  Star,
  Bookmark,
  Mic,
  Volume2,
  ZoomIn,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { IconId } from './types';

/**
 * The **built-in icon set** (Sprint 6, FR-006/Q1) — the curated lucide subset a user can pick from when
 * replacing a toolbar button's icon. Custom uploaded images are out of scope, so an icon override is just
 * a serializable {@link IconId} stored in `toolbarStore`. Each entry has a stable id, its lucide
 * component, and an i18n accessible name (`shell.icon.*`) for the picker.
 */
export interface IconDefinition {
  readonly id: IconId;
  readonly component: LucideIcon;
  readonly labelKey: string;
}

export const ICON_REGISTRY: readonly IconDefinition[] = [
  { id: 'play', component: Play, labelKey: 'shell.icon.play' },
  { id: 'stop', component: Square, labelKey: 'shell.icon.stop' },
  { id: 'record', component: Circle, labelKey: 'shell.icon.record' },
  { id: 'select', component: MousePointer2, labelKey: 'shell.icon.select' },
  { id: 'cut', component: Scissors, labelKey: 'shell.icon.cut' },
  { id: 'save', component: Save, labelKey: 'shell.icon.save' },
  { id: 'export', component: Download, labelKey: 'shell.icon.export' },
  { id: 'undo', component: Undo2, labelKey: 'shell.icon.undo' },
  { id: 'redo', component: Redo2, labelKey: 'shell.icon.redo' },
  { id: 'effects', component: SlidersHorizontal, labelKey: 'shell.icon.effects' },
  { id: 'settings', component: Settings2, labelKey: 'shell.icon.settings' },
  { id: 'star', component: Star, labelKey: 'shell.icon.star' },
  { id: 'bookmark', component: Bookmark, labelKey: 'shell.icon.bookmark' },
  { id: 'mic', component: Mic, labelKey: 'shell.icon.mic' },
  { id: 'volume', component: Volume2, labelKey: 'shell.icon.volume' },
  { id: 'zoom', component: ZoomIn, labelKey: 'shell.icon.zoom' },
] as const;

const BY_ID = new Map<IconId, IconDefinition>(ICON_REGISTRY.map((icon) => [icon.id, icon]));

/** The icon definition for an id, or `undefined` if not in the built-in set. */
export function iconDefinition(id: IconId): IconDefinition | undefined {
  return BY_ID.get(id);
}

/** Whether a raw string is a known built-in icon id (used to drop stale overrides on rehydrate). */
export function isIconId(value: string): value is IconId {
  return BY_ID.has(value as IconId);
}

/**
 * Resolve a button's effective icon component: the chosen override when it is a known built-in icon,
 * otherwise the command's default. Falls back so an unknown/stale override never shows a broken icon
 * (FR-006, data-model "Icon").
 */
export function resolveIcon(id: IconId | undefined, fallback: IconId): LucideIcon {
  const chosen = id ? BY_ID.get(id) : undefined;
  return (chosen ?? BY_ID.get(fallback))?.component ?? Square;
}
