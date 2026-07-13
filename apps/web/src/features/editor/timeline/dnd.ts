import type { BringInFile } from '../io/bringIn';

/**
 * Drag-and-drop payload for bringing a catalog file into the editor (Sprint 15, feature 023, FR-008).
 * A draggable catalog row stamps the file with `setFileDragData`; the editor drop zone reads it with
 * `readFileDragData`. Only the fields the editor needs (`id`, `name`, `media`) travel on the wire.
 */

export const FILE_DND_MIME = 'application/x-audiomam-file';

export function setFileDragData(dataTransfer: DataTransfer, file: BringInFile): void {
  const payload: BringInFile = { id: file.id, name: file.name, media: file.media };
  dataTransfer.setData(FILE_DND_MIME, JSON.stringify(payload));
  dataTransfer.setData('text/plain', file.name);
  dataTransfer.effectAllowed = 'copy';
}

export function readFileDragData(dataTransfer: DataTransfer): BringInFile | null {
  const raw = dataTransfer.getData(FILE_DND_MIME);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as BringInFile;
    return parsed && typeof parsed.id === 'string' ? parsed : null;
  } catch {
    return null;
  }
}
