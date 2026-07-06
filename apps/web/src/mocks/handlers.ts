import { http, HttpResponse } from 'msw';
import type { Workspace, WorkspaceSnapshotEnvelope, WorkspaceUiState } from '@lib/apiClient';

const base = 'http://localhost/api';

// --- Workspaces (Sprint 7): an in-memory per-run store honoring the contract's problem codes. ---

const WORKSPACE_LIMIT = 50;

let workspaceRows: Workspace[] = [];
let workspaceUiState: WorkspaceUiState = { activeWorkspaceId: null, activeIsBuiltin: false };
let workspaceSeq = 0;

/** Reset (and optionally seed) the in-memory workspace mock between tests. */
export function resetWorkspaceMocks(seed?: {
  workspaces?: Workspace[];
  uiState?: WorkspaceUiState;
}): void {
  workspaceRows = seed?.workspaces ? [...seed.workspaces] : [];
  workspaceUiState = seed?.uiState ?? { activeWorkspaceId: null, activeIsBuiltin: false };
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
    workspaceUiState = body;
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
    ]),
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
    return HttpResponse.json({ folders: children, files: [] });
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
];
