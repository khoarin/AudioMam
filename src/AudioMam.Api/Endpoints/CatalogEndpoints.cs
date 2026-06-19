using AudioMam.Application.Catalog;
using AudioMam.Application.Catalog.BrowseFolder;
using AudioMam.Application.Catalog.CreateFolder;
using AudioMam.Application.Catalog.DeleteFolder;
using AudioMam.Application.Catalog.ListRootFolders;
using AudioMam.Application.Catalog.RenameFolder;
using AudioMam.Domain;
using AudioMam.Domain.Identity.Ports;
using Microsoft.FeatureManagement;

namespace AudioMam.Api.Endpoints;

public sealed record CreateFolderBody(string Name, Guid? ParentId, bool? IsPersonal);

public sealed record RenameFolderBody(string Name);

/// <summary>
/// Catalog folder-tree HTTP surface (Sprint 3). The whole group requires an authenticated session
/// and is gated behind the <c>Catalog</c> feature flag (404 when disabled, FR-017). Endpoints stay
/// thin: translate HTTP ↔ commands/queries and map domain failures to RFC 7807 problems with stable
/// codes the client localizes (FR-010/FR-016). The owner is the current authenticated user.
/// </summary>
public static class CatalogEndpoints
{
    public static void MapCatalogEndpoints(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api/folders").RequireAuthorization();

        group.AddEndpointFilter(async (ctx, next) =>
        {
            var features = ctx.HttpContext.RequestServices.GetRequiredService<IFeatureManager>();
            if (!await features.IsEnabledAsync("Catalog"))
                return Results.NotFound();
            return await next(ctx);
        });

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

        // GET /api/folders/{id}/contents — direct child folders + file entries (by name).
        group.MapGet("/{id:guid}/contents", async (Guid id, BrowseFolderHandler handler, HttpContext ctx, CancellationToken ct) =>
            await Guard(ctx, async () =>
            {
                var contents = await handler.ExecuteAsync(new BrowseFolderQuery(id), ct);
                return Results.Ok(contents);
            }));

        // PATCH /api/folders/{id} — rename.
        group.MapPatch("/{id:guid}", async (Guid id, RenameFolderBody body, RenameFolderHandler handler, HttpContext ctx, CancellationToken ct) =>
            await Guard(ctx, async () =>
            {
                var dto = await handler.ExecuteAsync(new RenameFolderCommand(id, body.Name), ct);
                return Results.Ok(dto);
            }));

        // DELETE /api/folders/{id} — soft-delete the folder and its contents (recoverable).
        group.MapDelete("/{id:guid}", async (Guid id, DeleteFolderHandler handler, HttpContext ctx, CancellationToken ct) =>
            await Guard(ctx, async () =>
            {
                await handler.ExecuteAsync(new DeleteFolderCommand(id), ct);
                return Results.NoContent();
            }));
    }

    private static Guid OwnerId(HttpContext ctx, IUserRepository users)
    {
        var username = ctx.User.Identity?.Name
            ?? throw new InvalidOperationException("Authenticated principal has no name.");
        var user = users.FindByUsername(username)
            ?? throw new InvalidOperationException($"Authenticated user '{username}' was not found.");
        return user.Id.Value;
    }

    private static async Task<IResult> Guard(HttpContext ctx, Func<Task<IResult>> action)
    {
        try
        {
            return await action();
        }
        catch (DuplicateFolderNameException)
        {
            return ApiProblems.Make(ctx, StatusCodes.Status409Conflict,
                "catalog.folder.duplicate_name", "A folder with this name already exists here.");
        }
        catch (FolderNotFoundException)
        {
            return ApiProblems.Make(ctx, StatusCodes.Status404NotFound,
                "catalog.folder.not_found", "The folder was not found.");
        }
        catch (DomainException ex)
        {
            var code = ex.Message.Contains("depth", StringComparison.OrdinalIgnoreCase)
                ? "catalog.folder.depth_exceeded"
                : "catalog.folder.invalid_name";
            return ApiProblems.Make(ctx, StatusCodes.Status400BadRequest, code, ex.Message);
        }
    }
}
