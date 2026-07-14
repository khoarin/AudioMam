using AudioMam.Application.Catalog;
using AudioMam.Application.Catalog.ChangeFileStatus;
using AudioMam.Application.Catalog.CopyFileEntry;
using AudioMam.Application.Catalog.CreateFileLink;
using AudioMam.Application.Catalog.GetFileEntry;
using AudioMam.Application.Catalog.GetFileHistory;
using AudioMam.Application.Catalog.MoveFileEntry;
using AudioMam.Application.Catalog.RenameFileEntry;
using AudioMam.Application.Catalog.RestoreFileEntry;
using AudioMam.Application.Catalog.TrashFileEntry;
using AudioMam.Application.Catalog.UpdateFileMetadata;
using AudioMam.Domain.Identity.Ports;
using static AudioMam.Api.Endpoints.EndpointExtensions;

namespace AudioMam.Api.Endpoints;

public sealed record RenameFileBody(string Name);

public sealed record ChangeFileStatusBody(Guid StatusId);

/// <summary>The full editable AM field set — a whole-form save (feature 018 US1).</summary>
public sealed record UpdateFileMetadataBody(
    string? Title, Guid GroupId, Guid CategoryId, string? Description, string? Author,
    string? Editor, string? Source, Guid? LanguageId, DateTimeOffset? AirAt, string[]? Keywords);

public sealed record MoveFileBody(Guid TargetFolderId);

public sealed record CopyFileBody(Guid TargetFolderId, string Mode);

public sealed record CreateFileLinkBody(Guid FolderId);

/// <summary>
/// Catalog per-file lifecycle HTTP surface (Sprint 10+): rename, metadata, status, move, copy,
/// link, trash, restore, history, and full read. Rides the <c>Catalog</c> group; individual
/// endpoints add their story flag (FileOps / Metadata). Thin translation over commands/queries with
/// the shared <see cref="EndpointExtensions.Guard"/> error mapping.
/// </summary>
public static class FileEndpoints
{
    public static void MapFileEndpoints(this IEndpointRouteBuilder app)
    {
        var files = WithCatalogFlag(app.MapGroup("/api/files").RequireAuthorization());

        // PATCH /api/files/{id} — Sprint 10 rename of the unique name only (write right; the title
        // is not editable here). Gated by the FileOps flag (Principle III).
        WithFileOpsFlag(files.MapPatch("/{id:guid}",
            async (Guid id, RenameFileBody body, RenameFileEntryHandler handler, HttpContext ctx, IUserRepository users, CancellationToken ct) =>
            await Guard(ctx, async () =>
            {
                var dto = await handler.ExecuteAsync(new RenameFileEntryCommand(id, body.Name, OwnerId(ctx, users)), ct);
                return Results.Ok(dto);
            })));

        // PATCH /api/files/{id}/metadata — Sprint 11 AM form save (write right; whole editable
        // set; the server diffs and appends one history entry per effective save). Gated by the
        // Metadata flag (Principle III).
        WithMetadataFlag(files.MapPatch("/{id:guid}/metadata",
            async (Guid id, UpdateFileMetadataBody body, UpdateFileMetadataHandler handler, HttpContext ctx, IUserRepository users, CancellationToken ct) =>
            await Guard(ctx, async () =>
            {
                var dto = await handler.ExecuteAsync(new UpdateFileMetadataCommand(
                    id, OwnerId(ctx, users), body.Title, body.GroupId, body.CategoryId,
                    body.Description, body.Author, body.Editor, body.Source,
                    body.LanguageId, body.AirAt, body.Keywords ?? []), ct);
                return Results.Ok(dto);
            })));

        // POST /api/files/{id}/status — Sprint 11 manual status change (write right; free-form
        // over the fixed seeded set; no-op on the current status). Gated by the Metadata flag.
        WithMetadataFlag(files.MapPost("/{id:guid}/status",
            async (Guid id, ChangeFileStatusBody body, ChangeFileStatusHandler handler, HttpContext ctx, IUserRepository users, CancellationToken ct) =>
            await Guard(ctx, async () =>
            {
                var dto = await handler.ExecuteAsync(
                    new ChangeFileStatusCommand(id, body.StatusId, OwnerId(ctx, users)), ct);
                return Results.Ok(dto);
            })));

        // POST /api/files/{id}/move — Sprint 10 move between folders (write on source AND
        // destination). The flattened response carries `replacedLink` — true when a link to this
        // same file in the destination was auto-replaced (clarified rule).
        WithFileOpsFlag(files.MapPost("/{id:guid}/move",
            async (Guid id, MoveFileBody body, MoveFileEntryHandler handler, HttpContext ctx, IUserRepository users, CancellationToken ct) =>
            await Guard(ctx, async () =>
            {
                var result = await handler.ExecuteAsync(
                    new MoveFileEntryCommand(id, body.TargetFolderId, OwnerId(ctx, users)), ct);
                var f = result.File;
                return Results.Ok(new
                {
                    id = f.Id, folderId = f.FolderId, name = f.Name, title = f.Title,
                    ownerId = f.OwnerId, groupId = f.GroupId, categoryId = f.CategoryId,
                    statusId = f.StatusId, media = f.Media, replacedLink = result.ReplacedLink,
                });
            })));

        // POST /api/files/{id}/copy — Sprint 10 copy (full / metadata-only). Read on source +
        // write on destination; the copy takes the initial status and the actor as owner.
        WithFileOpsFlag(files.MapPost("/{id:guid}/copy",
            async (Guid id, CopyFileBody body, CopyFileEntryHandler handler, HttpContext ctx, IUserRepository users, CancellationToken ct) =>
            await Guard(ctx, async () =>
            {
                var mode = body.Mode.Equals("metadataOnly", StringComparison.OrdinalIgnoreCase)
                    ? CopyMode.MetadataOnly : CopyMode.Full;
                var dto = await handler.ExecuteAsync(
                    new CopyFileEntryCommand(id, body.TargetFolderId, mode, OwnerId(ctx, users)), ct);
                return Results.Created($"/api/files/{dto.Id}", dto);
            })));

        // POST /api/files/{id}/links — Sprint 10 US5: link the file into another folder (read on
        // source + write on destination). The link resolves the root; refused on same-folder,
        // already-linked, or a shown-name collision.
        WithFileOpsFlag(files.MapPost("/{id:guid}/links",
            async (Guid id, CreateFileLinkBody body, CreateFileLinkHandler handler, HttpContext ctx, IUserRepository users, CancellationToken ct) =>
            await Guard(ctx, async () =>
            {
                var dto = await handler.ExecuteAsync(new CreateFileLinkCommand(id, body.FolderId, OwnerId(ctx, users)), ct);
                return Results.Created($"/api/links/{dto.Id}", dto);
            })));

        // DELETE /api/files/{id} — Sprint 10 trash (soft-delete; delete right). Refused while the
        // file is a root with live links (clarified constraint).
        WithFileOpsFlag(files.MapDelete("/{id:guid}",
            async (Guid id, bool? confirm, TrashFileEntryHandler handler, HttpContext ctx, IUserRepository users, CancellationToken ct) =>
            await Guard(ctx, async () =>
            {
                // ?confirm=true (feature 032 US4, Q11) acknowledges the virtual-EDL-reference
                // warning; absent + no references ⇒ exactly the pre-032 behavior.
                await handler.ExecuteAsync(new TrashFileEntryCommand(id, OwnerId(ctx, users), confirm ?? false), ct);
                return Results.NoContent();
            })));

        // POST /api/files/{id}/restore — Sprint 10 restore from trash (delete right).
        WithFileOpsFlag(files.MapPost("/{id:guid}/restore",
            async (Guid id, RestoreFileEntryHandler handler, HttpContext ctx, IUserRepository users, CancellationToken ct) =>
            await Guard(ctx, async () =>
            {
                var dto = await handler.ExecuteAsync(new RestoreFileEntryCommand(id, OwnerId(ctx, users)), ct);
                return Results.Ok(dto);
            })));

        // GET /api/files/{id}/history — Sprint 11 US3: the file's history, newest first (read
        // right; trashed files follow the trash-visibility rule). Gated by the Metadata flag.
        WithMetadataFlag(files.MapGet("/{id:guid}/history",
            async (Guid id, GetFileHistoryHandler handler, HttpContext ctx, IUserRepository users, CancellationToken ct) =>
            await Guard(ctx, async () =>
                Results.Ok(await handler.ExecuteAsync(new GetFileHistoryQuery(id, OwnerId(ctx, users)), ct)))));

        // GET /api/files/{id} — full file-entry metadata (read right; file owner always allowed).
        files.MapGet("/{id:guid}", async (Guid id, GetFileEntryHandler handler, HttpContext ctx, IUserRepository users, CancellationToken ct) =>
            await Guard(ctx, async () =>
            {
                var dto = await handler.ExecuteAsync(new GetFileEntryQuery(id, OwnerId(ctx, users)), ct);
                return Results.Ok(dto);
            }));
    }
}
