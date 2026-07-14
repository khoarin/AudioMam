using AudioMam.Application.Catalog.BrowseFolder;
using AudioMam.Application.Catalog.CreateFileEntry;
using AudioMam.Application.Catalog.CreateFolder;
using AudioMam.Application.Catalog.DeleteFolder;
using AudioMam.Application.Catalog.FolderAccess;
using AudioMam.Application.Catalog.ListRootFolders;
using AudioMam.Application.Catalog.RenameFolder;
using AudioMam.Domain.Identity.Ports;
using static AudioMam.Api.Endpoints.EndpointExtensions;

namespace AudioMam.Api.Endpoints;

public sealed record CreateFolderBody(string Name, Guid? ParentId, bool? IsPersonal);

public sealed record RenameFolderBody(string Name);

public sealed record SetFolderAccessBody(IReadOnlyList<AccessGrantDto> Grants);

public sealed record CreateFileEntryBody(
    string Name, string? Title, Guid? GroupId, Guid? CategoryId, Guid? StatusId);

/// <summary>
/// Catalog folder-tree HTTP surface (Sprint 3): roots, create, contents, rename, delete, access
/// grants, and the create-empty-file-entry endpoint. Gated behind the <c>Catalog</c> feature flag
/// (404 when disabled, FR-017). Endpoints stay thin: translate HTTP ↔ commands/queries and map
/// domain failures to RFC 7807 problems (via the shared <see cref="EndpointExtensions.Guard"/>).
/// </summary>
public static class FolderEndpoints
{
    public static void MapFolderEndpoints(this IEndpointRouteBuilder app)
    {
        var group = WithCatalogFlag(app.MapGroup("/api/folders").RequireAuthorization());

        // GET /api/folders — the current user's root folders (tree top level).
        group.MapGet("", async (ListRootFoldersHandler handler, HttpContext ctx, IUserRepository users, CancellationToken ct) =>
            await Guard(ctx, async () =>
            {
                var roots = await handler.ExecuteAsync(new ListRootFoldersQuery(OwnerId(ctx, users)), ct);
                return Results.Ok(roots);
            }));

        // POST /api/folders — create a root (parentId null) or child folder.
        group.MapPost("", async (CreateFolderBody body, CreateFolderHandler handler, HttpContext ctx, IUserRepository users, CancellationToken ct) =>
            await Guard(ctx, async () =>
            {
                var dto = await handler.ExecuteAsync(
                    new CreateFolderCommand(OwnerId(ctx, users), body.Name, body.ParentId, body.IsPersonal ?? false), ct);
                return Results.Created($"/api/folders/{dto.Id}", dto);
            }));

        // GET /api/folders/{id}/contents — direct child folders + file entries (browse right).
        group.MapGet("/{id:guid}/contents", async (Guid id, BrowseFolderHandler handler, HttpContext ctx, IUserRepository users, CancellationToken ct) =>
            await Guard(ctx, async () =>
            {
                var contents = await handler.ExecuteAsync(new BrowseFolderQuery(id, OwnerId(ctx, users)), ct);
                return Results.Ok(contents);
            }));

        // PATCH /api/folders/{id} — rename (write right).
        group.MapPatch("/{id:guid}", async (Guid id, RenameFolderBody body, RenameFolderHandler handler, HttpContext ctx, IUserRepository users, CancellationToken ct) =>
            await Guard(ctx, async () =>
            {
                var dto = await handler.ExecuteAsync(new RenameFolderCommand(id, body.Name, OwnerId(ctx, users)), ct);
                return Results.Ok(dto);
            }));

        // DELETE /api/folders/{id} — soft-delete the folder and its contents (delete right).
        group.MapDelete("/{id:guid}", async (Guid id, DeleteFolderHandler handler, HttpContext ctx, IUserRepository users, CancellationToken ct) =>
            await Guard(ctx, async () =>
            {
                await handler.ExecuteAsync(new DeleteFolderCommand(id, OwnerId(ctx, users)), ct);
                return Results.NoContent();
            }));

        // GET /api/folders/{id}/access — the folder's explicit grants (browse right).
        group.MapGet("/{id:guid}/access", async (Guid id, GetFolderAccessHandler handler, HttpContext ctx, IUserRepository users, CancellationToken ct) =>
            await Guard(ctx, async () =>
            {
                var dto = await handler.ExecuteAsync(new GetFolderAccessQuery(id, OwnerId(ctx, users)), ct);
                return Results.Ok(dto);
            }));

        // PUT /api/folders/{id}/access — replace the grant set atomically (folder owner only).
        group.MapPut("/{id:guid}/access", async (Guid id, SetFolderAccessBody body, SetFolderAccessHandler handler, HttpContext ctx, IUserRepository users, CancellationToken ct) =>
            await Guard(ctx, async () =>
            {
                await handler.ExecuteAsync(
                    new SetFolderAccessCommand(id, OwnerId(ctx, users), body.Grants), ct);
                return Results.NoContent();
            }));

        // POST /api/folders/{id}/files — create a file entry (Sprint 8; defaults applied per FR-002).
        group.MapPost("/{id:guid}/files", async (Guid id, CreateFileEntryBody body, CreateFileEntryHandler handler, HttpContext ctx, IUserRepository users, CancellationToken ct) =>
            await Guard(ctx, async () =>
            {
                var dto = await handler.ExecuteAsync(
                    new CreateFileEntryCommand(id, OwnerId(ctx, users), body.Name, body.Title,
                        body.GroupId, body.CategoryId, body.StatusId), ct);
                return Results.Created($"/api/files/{dto.Id}", dto);
            }));
    }
}
