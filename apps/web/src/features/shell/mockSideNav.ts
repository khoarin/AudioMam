/**
 * Static, purely-visual mock content for the left navigation rail (Sprint 2) — mirroring the mockup
 * (`docs/mockup/edit-page.html`) so the populated layout is previewable from day one. No real folder
 * or clip data, no navigation; the real folder tree / search / clipbin fill these in later sprints.
 * Names include Vietnamese to exercise FR-010 (diacritics + longer labels).
 */

export interface NavFolder {
  id: string;
  name: string;
  /** `link` renders the linked-folder icon (a folder that points elsewhere). */
  kind: 'folder' | 'link';
  selected?: boolean;
}

export interface NavClip {
  id: string;
  name: string;
}

export const mockFolders: NavFolder[] = [
  { id: 'f-thoisu', name: 'Thời sự', kind: 'folder', selected: true },
  { id: 'f-amnhac', name: 'Âm nhạc', kind: 'folder' },
  { id: 'f-chung', name: 'Kho chung', kind: 'link' },
];

export const mockClips: NavClip[] = [
  { id: 'c-intro', name: 'Intro' },
  { id: 'c-bed', name: 'Tiếng nền' },
];
