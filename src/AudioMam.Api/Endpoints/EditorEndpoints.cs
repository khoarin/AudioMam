using System.Text.Json;
using AudioMam.Application.Editor.DeleteEdit;
using AudioMam.Application.Editor.GetEdit;
using AudioMam.Application.Editor.ListEdits;
using AudioMam.Application.Editor.RenameEdit;
using AudioMam.Application.Editor.SaveEdit;
using AudioMam.Domain.Identity.Ports;
using static AudioMam.Api.Endpoints.EditorEndpointExtensions;

namespace AudioMam.Api.Endpoints;

public sealed record SaveEditBody(string Name, JsonElement Document);

public sealed record RenameEditBody(string Name);

/// <summary>
/// Editor saved-edit HTTP surface for the per-user Editor context (Sprint 15, feature 023): the EDL
/// document CRUD. The whole group requires an authenticated session and is gated behind the
/// <c>Editor</c> feature flag (404 when disabled, FR-017). Endpoints stay thin: translate HTTP ↔
/// commands/queries and map failures to RFC 7807 (via the shared <see cref="EditorEndpointExtensions.Guard"/>).
/// The owner is the current authenticated user; the EDL document is passed through verbatim.
/// </summary>
public static class EditorEndpoints
{
    public static void MapEditorEndpoints(this IEndpointRouteBuilder app)
    {
        var group = RequireEditorFlag(app.MapGroup("/api/editor").RequireAuthorization());

        // GET /api/editor/edits — the caller's saved edits (private, per-user), newest first.
        group.MapGet("/edits",
            async (ListEditsHandler handler, HttpContext ctx, IUserRepository users, CancellationToken ct) =>
            await Guard(ctx, async () =>
                Results.Ok(await handler.ExecuteAsync(new ListEditsQuery(OwnerId(ctx, users)), ct))));

        // POST /api/editor/edits — save an edit; re-using a name upserts it (FR-012).
        group.MapPost("/edits",
            async (SaveEditBody body, SaveEditHandler handler, HttpContext ctx, IUserRepository users, CancellationToken ct) =>
            await Guard(ctx, async () =>
            {
                var dto = await handler.ExecuteAsync(
                    new SaveEditCommand(OwnerId(ctx, users), body.Name, body.Document.GetRawText()), ct);
                return Results.Ok(dto);
            }));

        // GET /api/editor/edits/{id} — one edit's full EDL document (reopen — FR-013).
        group.MapGet("/edits/{id:guid}",
            async (Guid id, GetEditHandler handler, HttpContext ctx, IUserRepository users, CancellationToken ct) =>
            await Guard(ctx, async () =>
                Results.Ok(await handler.ExecuteAsync(new GetEditQuery(OwnerId(ctx, users), id), ct))));

        // PUT /api/editor/edits/{id} — rename an edit (document unchanged).
        group.MapPut("/edits/{id:guid}",
            async (Guid id, RenameEditBody body, RenameEditHandler handler, HttpContext ctx, IUserRepository users, CancellationToken ct) =>
            await Guard(ctx, async () =>
            {
                var dto = await handler.ExecuteAsync(
                    new RenameEditCommand(OwnerId(ctx, users), id, body.Name), ct);
                return Results.Ok(dto);
            }));

        // DELETE /api/editor/edits/{id} — delete an edit (idempotent).
        group.MapDelete("/edits/{id:guid}",
            async (Guid id, DeleteEditHandler handler, HttpContext ctx, IUserRepository users, CancellationToken ct) =>
            await Guard(ctx, async () =>
            {
                await handler.ExecuteAsync(new DeleteEditCommand(OwnerId(ctx, users), id), ct);
                return Results.NoContent();
            }));
    }
}
