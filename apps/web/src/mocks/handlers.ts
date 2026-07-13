import { http, HttpResponse } from 'msw';
import type {
  FileEntry,
  Workspace,
  WorkspaceSnapshotEnvelope,
  WorkspaceUiState,
} from '@lib/apiClient';

const base = 'http://localhost/api';

// --- Workspaces (Sprint 7): an in-memory per-run store honoring the contract's problem codes. ---

const WORKSPACE_LIMIT = 50;

const defaultUiState = (): WorkspaceUiState => ({
  activeWorkspaceId: null,
  activeIsBuiltin: false,
  browserDisplayMode: null,
});

let workspaceRows: Workspace[] = [];
let workspaceUiState: WorkspaceUiState = defaultUiState();
let workspaceSeq = 0;

/** Reset (and optionally seed) the in-memory workspace mock between tests. */
export function resetWorkspaceMocks(seed?: {
  workspaces?: Workspace[];
  uiState?: WorkspaceUiState;
}): void {
  workspaceRows = seed?.workspaces ? [...seed.workspaces] : [];
  workspaceUiState = seed?.uiState ?? defaultUiState();
  workspaceSeq = workspaceRows.length;
}

function workspaceProblem(status: number, code: string) {
  return HttpResponse.json({ title: code, status, code }, { status });
}

function summaryOf(w: Workspace) {
  return { id: w.id, name: w.name, isDefault: w.isDefault, updatedAt: w.updatedAt };
}

function nameTaken(name: string, excludeId?: string): boolean {
  const key = name.trim().toLowerCase();
  return workspaceRows.some((w) => w.id !== excludeId && w.name.trim().toLowerCase() === key);
}

function invalidName(name: unknown): boolean {
  return typeof name !== 'string' || name.trim().length === 0 || name.trim().length > 60;
}

const workspaceHandlers = [
  http.get(`${base}/workspaces`, () =>
    HttpResponse.json(
      workspaceRows
        .slice()
        .sort((a, b) => a.name.localeCompare(b.name))
        .map(summaryOf),
    ),
  ),
  http.post(`${base}/workspaces`, async ({ request }) => {
    const body = (await request.json()) as { name: string; snapshot: WorkspaceSnapshotEnvelope };
    if (invalidName(body.name)) return workspaceProblem(400, 'workspaces.invalid_name');
    if (workspaceRows.length >= WORKSPACE_LIMIT)
      return workspaceProblem(409, 'workspaces.limit_reached');
    if (nameTaken(body.name)) return workspaceProblem(409, 'workspaces.duplicate_name');
    workspaceSeq += 1;
    const now = new Date(2026, 6, 5, 12, 0, workspaceSeq).toISOString();
    const created: Workspace = {
      id: `ws-${workspaceSeq}`,
      name: body.name.trim(),
      isDefault: false,
      updatedAt: now,
      createdAt: now,
      snapshot: body.snapshot,
    };
    workspaceRows.push(created);
    return HttpResponse.json(created, { status: 201 });
  }),
  // Literal route registered before /workspaces/:id so "ui-state" is not captured as an id.
  http.get(`${base}/workspaces/ui-state`, () => HttpResponse.json(workspaceUiState)),
  http.put(`${base}/workspaces/ui-state`, async ({ request }) => {
    const body = (await request.json()) as WorkspaceUiState;
    if (body.activeWorkspaceId && !workspaceRows.some((w) => w.id === body.activeWorkspaceId)) {
      return workspaceProblem(404, 'workspaces.not_found');
    }
    // PUT replaces the WHOLE state — an omitted browserDisplayMode resets to the default (null).
    workspaceUiState = {
      activeWorkspaceId: body.activeWorkspaceId,
      activeIsBuiltin: body.activeIsBuiltin,
      browserDisplayMode: body.browserDisplayMode ?? null,
    };
    return new HttpResponse(null, { status: 204 });
  }),
  http.get(`${base}/workspaces/:id`, ({ params }) => {
    const found = workspaceRows.find((w) => w.id === params.id);
    return found ? HttpResponse.json(found) : workspaceProblem(404, 'workspaces.not_found');
  }),
  http.put(`${base}/workspaces/:id`, async ({ params, request }) => {
    const found = workspaceRows.find((w) => w.id === params.id);
    if (!found) return workspaceProblem(404, 'workspaces.not_found');
    const body = (await request.json()) as {
      name?: string;
      snapshot?: WorkspaceSnapshotEnvelope;
    };
    if (body.name === undefined && body.snapshot === undefined)
      return workspaceProblem(400, 'workspaces.invalid_update');
    if (body.name !== undefined) {
      if (invalidName(body.name)) return workspaceProblem(400, 'workspaces.invalid_name');
      if (nameTaken(body.name, found.id)) return workspaceProblem(409, 'workspaces.duplicate_name');
      found.name = body.name.trim();
    }
    if (body.snapshot !== undefined) found.snapshot = body.snapshot;
    found.updatedAt = new Date(2026, 6, 5, 12, 30, (workspaceSeq += 1)).toISOString();
    return HttpResponse.json(found);
  }),
  http.delete(`${base}/workspaces/:id`, ({ params }) => {
    const index = workspaceRows.findIndex((w) => w.id === params.id);
    if (index < 0) return workspaceProblem(404, 'workspaces.not_found');
    workspaceRows.splice(index, 1);
    if (workspaceUiState.activeWorkspaceId === params.id) {
      workspaceUiState = { ...workspaceUiState, activeWorkspaceId: null }; // ON DELETE SET NULL
    }
    return new HttpResponse(null, { status: 204 });
  }),
  http.put(`${base}/workspaces/:id/default`, ({ params }) => {
    const found = workspaceRows.find((w) => w.id === params.id);
    if (!found) return workspaceProblem(404, 'workspaces.not_found');
    for (const w of workspaceRows) w.isDefault = w.id === found.id;
    return HttpResponse.json(summaryOf(found));
  }),
];

/** File entries (with and without media) served for a browsed folder — already server-sorted. */
function browserFileFixtures(folderId: string): FileEntry[] {
  return [
    {
      id: 'file-1',
      folderId,
      name: 'Bản tin sáng.wav',
      title: 'Bản tin sáng',
      ownerId: 'u1',
      groupId: 'g1',
      categoryId: 'cat-news',
      statusId: 'st-draft',
      media: {
        format: 'pcm_wav',
        durationMs: 83_000,
        sampleRateHz: 48_000,
        channels: 2,
        bitDepth: 16,
        bitRateKbps: null,
        sizeBytes: 15_936_000,
        sourceFileName: 'ban-tin-sang.wav',
      },
    },
    {
      id: 'file-2',
      folderId,
      name: 'Đưa cơm cho mẹ đi cày.mp2',
      title: null,
      ownerId: 'u1',
      groupId: 'g1',
      categoryId: 'cat-music',
      statusId: 'st-approved',
      media: {
        format: 'mpeg1_layer2',
        durationMs: 245_000,
        sampleRateHz: 48_000,
        channels: 2,
        bitDepth: null,
        bitRateKbps: 256,
        sizeBytes: 7_840_000,
        sourceFileName: 'dua-com-cho-me-di-cay.mp2',
      },
    },
    {
      id: 'file-3',
      folderId,
      name: 'Phóng sự chưa thu.wav',
      title: null,
      ownerId: 'u2',
      groupId: 'g2',
      categoryId: 'cat-news',
      statusId: 'st-draft',
      media: null, // placeholder entry — no imported audio yet
    },
  ];
}

// --- Editor saved edits (Sprint 15, feature 023): in-memory per-run store. ---

interface EditRow {
  id: string;
  name: string;
  document: unknown;
  createdAt: string;
  updatedAt: string;
}

let editRows: EditRow[] = [];
let editSeq = 0;

/** Reset the in-memory editor mock between tests. */
export function resetEditorMocks() {
  editRows = [];
  editSeq = 0;
}

const editorHandlers = [
  // Sprint 22 US4 (feature 032): virtual EDL catalog files.
  http.post(`${base}/folders/:folderId/files/edl`, ({ params }) =>
    HttpResponse.json(
      { id: 'mock-edl-file-1', folderId: params.folderId, name: 'mock edl', title: null, media: null, kind: 'edl' },
      { status: 201 },
    ),
  ),
  http.get(`${base}/files/:fileId/edl`, () =>
    HttpResponse.json({ document: { version: 7, timeline: { sampleRate: 48_000 }, tracks: [] } }),
  ),
  http.put(`${base}/files/:fileId/edl`, () => new HttpResponse(null, { status: 204 })),
  // Sprint 22 US3 (feature 032): save a rendered edit master into the catalog.
  http.post(`${base}/folders/:folderId/files/from-edit`, ({ params }) =>
    HttpResponse.json(
      { id: 'mock-saved-file-1', folderId: params.folderId, name: 'render', title: null, media: { format: 'pcm_wav' } },
      { status: 201 },
    ),
  ),
  // Sprint 22 US2 (feature 032): edit assets — merge bounces (internal, owner-scoped).
  http.post(`${base}/editor/assets`, () =>
    HttpResponse.json(
      { id: 'mock-asset-1', durationMs: 1000, sampleRateHz: 48_000, channels: 1, bitDepth: 16, sizeBytes: 4 },
      { status: 201 },
    ),
  ),
  http.get(`${base}/editor/assets/:id/media`, () =>
    HttpResponse.arrayBuffer(new Uint8Array([82, 73, 70, 70]).buffer, {
      headers: { 'Content-Type': 'audio/wav' },
    }),
  ),
  http.get(`${base}/editor/edits`, () =>
    HttpResponse.json(
      [...editRows]
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
        .map((e) => ({ id: e.id, name: e.name, updatedAt: e.updatedAt })),
    ),
  ),
  http.post(`${base}/editor/edits`, async ({ request }) => {
    const body = (await request.json()) as { name?: string; document?: unknown };
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    if (!name || name.length > 80) {
      return HttpResponse.json(
        { title: 'Invalid edit.', status: 400, code: 'editor.invalid_request' },
        { status: 400 },
      );
    }
    const now = new Date(2026, 6, 9, 12, editSeq++).toISOString();
    const existing = editRows.find((e) => e.name.toLowerCase() === name.toLowerCase());
    if (existing) {
      existing.document = body.document;
      existing.updatedAt = now;
      return HttpResponse.json({ ...existing, name });
    }
    const row: EditRow = {
      id: `edit-${editSeq}`,
      name,
      document: body.document,
      createdAt: now,
      updatedAt: now,
    };
    editRows.push(row);
    return HttpResponse.json(row);
  }),
  http.get(`${base}/editor/edits/:id`, ({ params }) => {
    const row = editRows.find((e) => e.id === params.id);
    return row
      ? HttpResponse.json(row)
      : HttpResponse.json({ title: 'Not found.', status: 404, code: 'editor.edit.not_found' }, { status: 404 });
  }),
  http.put(`${base}/editor/edits/:id`, async ({ params, request }) => {
    const row = editRows.find((e) => e.id === params.id);
    if (!row)
      return HttpResponse.json({ title: 'Not found.', status: 404, code: 'editor.edit.not_found' }, { status: 404 });
    const body = (await request.json()) as { name?: string };
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    if (!name || name.length > 80)
      return HttpResponse.json({ title: 'Invalid.', status: 400, code: 'editor.invalid_request' }, { status: 400 });
    if (editRows.some((e) => e.id !== row.id && e.name.toLowerCase() === name.toLowerCase()))
      return HttpResponse.json({ title: 'Conflict.', status: 409, code: 'editor.edit.name_conflict' }, { status: 409 });
    row.name = name;
    return HttpResponse.json(row);
  }),
  http.delete(`${base}/editor/edits/:id`, ({ params }) => {
    editRows = editRows.filter((e) => e.id !== params.id);
    return new HttpResponse(null, { status: 204 });
  }),
];

/** Network-boundary mocks mirroring the OpenAPI contract (docs/api). */
export const handlers = [
  http.post(`${base}/auth/login`, async ({ request }) => {
    const body = (await request.json()) as { username?: string; password?: string };
    if (body.username === 'admin' && body.password === 'pw-test') {
      return new HttpResponse(null, { status: 204 });
    }
    return HttpResponse.json(
      { title: 'Invalid credentials.', status: 401, code: 'auth.invalid_credentials' },
      { status: 401 },
    );
  }),
  http.post(`${base}/auth/logout`, () => new HttpResponse(null, { status: 204 })),
  // Default: no active session (tests that need an authenticated App override this).
  http.get(`${base}/auth/session`, () => new HttpResponse(null, { status: 401 })),
  http.get(`${base}/sample`, () =>
    HttpResponse.json({
      value: 'pong',
      generatedAt: '1970-01-01T00:00:00.000Z',
      correlationId: 'test-correlation',
    }),
  ),

  // Runtime feature flags (GET /features). Editor defaults off here; editor-on tests override this.
  http.get(`${base}/features`, () =>
    HttpResponse.json([
      { name: 'SampleBanner', enabled: false },
      { name: 'Catalog', enabled: true },
      { name: 'Editor', enabled: false },
      { name: 'ToolbarCustomization', enabled: false },
      { name: 'Workspaces', enabled: true },
      { name: 'FileOps', enabled: true },
      { name: 'Metadata', enabled: true },
      { name: 'Delivery', enabled: true },
      { name: 'Search', enabled: true },
    ]),
  ),

  // --- Sprint 13 (feature 021): quick full-text search. Default empty; tests override per scenario. ---
  http.get(`${base}/search`, () => HttpResponse.json({ results: [], hasMore: false })),

  // --- Sprint 14 (feature 022): result-view preference (columns + sort). Default view; echo on save. ---
  http.get(`${base}/search/preferences`, () =>
    HttpResponse.json({ columns: ['name', 'title', 'folder'], sort: { field: 'relevance', direction: 'asc' } }),
  ),
  http.put(`${base}/search/preferences`, async ({ request }) => HttpResponse.json(await request.json())),

  // --- Sprint 14 (feature 022): saved search profiles. Default empty; tests override per scenario. ---
  http.get(`${base}/search/profiles`, () => HttpResponse.json([])),
  http.post(`${base}/search/profiles`, async ({ request }) => {
    const body = (await request.json()) as { name: string; definition: unknown };
    return HttpResponse.json({
      id: 'profile-new',
      name: body.name,
      definition: body.definition,
      createdAt: '2026-07-08T00:00:00Z',
      updatedAt: '2026-07-08T00:00:00Z',
    });
  }),
  http.put(`${base}/search/profiles/:id`, async ({ request, params }) => {
    const body = (await request.json()) as { name: string };
    return HttpResponse.json({
      id: params.id,
      name: body.name,
      definition: { version: 1, query: '' },
      createdAt: '2026-07-08T00:00:00Z',
      updatedAt: '2026-07-08T00:00:00Z',
    });
  }),
  http.delete(`${base}/search/profiles/:id`, () => new HttpResponse(null, { status: 204 })),

  // --- Sprint 14 (feature 022): search history. Default empty buckets; tests override per scenario. ---
  http.get(`${base}/search/history`, () => HttpResponse.json({ today: [], last7Days: [], last30Days: [] })),
  http.post(`${base}/search/history`, () => new HttpResponse(null, { status: 204 })),
  http.delete(`${base}/search/history`, () => new HttpResponse(null, { status: 204 })),

  // --- Sprint 11 (feature 018): AM form reference pick-lists. Tests override per scenario. ---
  http.get(`${base}/languages`, () =>
    HttpResponse.json([
      { id: '44444444-4444-4444-4444-444444444402', code: 'en', name: 'English' },
      { id: '44444444-4444-4444-4444-444444444401', code: 'vi', name: 'Tiếng Việt' },
    ]),
  ),
  http.get(`${base}/categories`, () =>
    HttpResponse.json([
      {
        id: '22222222-2222-2222-2222-222222222222',
        name: 'Uncategorized',
        isSystem: true,
        children: [],
      },
      { id: 'cat-news', name: 'Thời sự', isSystem: false, children: [] },
    ]),
  ),
  http.get(`${base}/groups`, () =>
    HttpResponse.json([
      { id: '11111111-1111-1111-1111-111111111111', name: 'Default', memberIds: ['u1'] },
    ]),
  ),
  http.get(`${base}/statuses`, () =>
    HttpResponse.json([
      { id: 'status-archived', code: 'Archived', isInitial: false, isProtected: false },
      { id: 'status-new', code: 'New', isInitial: true, isProtected: false },
      { id: 'status-onair', code: 'OnAir', isInitial: false, isProtected: true },
      { id: 'status-ready', code: 'Ready', isInitial: false, isProtected: false },
    ]),
  ),

  // --- Sprint 12 (feature 019): MP3 download & watch-folder export. Tests override per scenario. ---
  http.get(`${base}/files/:id/download`, () =>
    // Original bytes, served unaltered (BWF/PCM → audio/wav; MPEG-1 Layer II → audio/mpeg).
    new HttpResponse(new Blob([new Uint8Array([1, 2, 3, 4])], { type: 'audio/wav' }), {
      status: 200,
      headers: {
        'Content-Type': 'audio/wav',
        'Content-Disposition': "attachment; filename*=UTF-8''download.wav",
      },
    }),
  ),
  http.post(`${base}/files/:id/export`, () =>
    HttpResponse.json({ exportedAs: 'ban-tin-20260708T031530123Z', format: 'bwf' }),
  ),

  // --- Catalog folder tree (Sprint 3). A tiny in-memory tree; tests override per scenario. ---
  http.get(`${base}/folders`, () =>
    HttpResponse.json([
      { id: 'root-1', name: 'Newsroom', parentId: null, ownerId: 'u1', isPersonal: false },
      { id: 'root-2', name: 'Bản tin', parentId: null, ownerId: 'u1', isPersonal: false },
    ]),
  ),
  http.get(`${base}/folders/:id/contents`, ({ params }) => {
    const children =
      params.id === 'root-1'
        ? [{ id: 'child-1', name: 'Sports', parentId: 'root-1', ownerId: 'u1', isPersonal: false }]
        : [];
    // Sprint 9: 'child-1' serves file entries with and without media, in server-sorted
    // (Vietnamese-aware) order — the client renders them exactly as received.
    return HttpResponse.json({
      folders: children,
      files: params.id === 'child-1' ? browserFileFixtures(params.id) : [],
    });
  }),
  http.post(`${base}/folders`, async ({ request }) => {
    const body = (await request.json()) as { name: string; parentId?: string | null };
    return HttpResponse.json(
      {
        id: 'new-folder',
        name: body.name,
        parentId: body.parentId ?? null,
        ownerId: 'u1',
        isPersonal: false,
      },
      { status: 201 },
    );
  }),
  http.patch(`${base}/folders/:id`, async ({ params, request }) => {
    const body = (await request.json()) as { name: string };
    return HttpResponse.json({
      id: params.id,
      name: body.name,
      parentId: null,
      ownerId: 'u1',
      isPersonal: false,
    });
  }),
  http.delete(`${base}/folders/:id`, () => new HttpResponse(null, { status: 204 })),

  // --- Workspaces (Sprint 7) ---
  ...workspaceHandlers,
  // --- Editor saved edits (Sprint 15) ---
  ...editorHandlers,
];
