using AudioMam.Application.Catalog;
using AudioMam.Application.Catalog.BrowseFolder;
using AudioMam.Application.Catalog.Categories;
using AudioMam.Application.Catalog.CreateFileEntry;
using AudioMam.Application.Catalog.CreateFolder;
using AudioMam.Application.Catalog.DeleteFolder;
using AudioMam.Application.Catalog.FolderAccess;
using AudioMam.Application.Catalog.GetFileEntry;
using AudioMam.Application.Catalog.ListRootFolders;
using AudioMam.Application.Catalog.RenameFolder;
using AudioMam.Domain;
using AudioMam.Domain.Identity.Ports;
using Microsoft.FeatureManagement;

namespace AudioMam.Api.Endpoints;

public sealed record CreateFolderBody(string Name, Guid? ParentId, bool? IsPersonal);

public sealed record RenameFolderBody(string Name);

public sealed record CreateFileEntryBody(
    string Name, string? Title, Guid? GroupId, Guid? CategoryId, Guid? StatusId);

public sealed record CreateCategoryBody(string Name, Guid? ParentId);

public sealed record RenameCategoryBody(string Name);

public sealed record SetFolderAccessBody(IReadOnlyList<AccessGrantDto> Grants);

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
        var group = WithCatalogFlag(app.MapGroup("/api/folders").RequireAuthorization());
        var files = WithCatalogFlag(app.MapGroup("/api/files").RequireAuthorization());
        var categories = WithCatalogFlag(app.MapGroup("/api/categories").RequireAuthorization());
        var statuses = WithCatalogFlag(app.MapGroup("/api/statuses").RequireAuthorization());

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

        // GET /api/files/{id} — full file-entry metadata (read right; file owner always allowed).
        files.MapGet("/{id:guid}", async (Guid id, GetFileEntryHandler handler, HttpContext ctx, IUserRepository users, CancellationToken ct) =>
            await Guard(ctx, async () =>
            {
                var dto = await handler.ExecuteAsync(new GetFileEntryQuery(id, OwnerId(ctx, users)), ct);
                return Results.Ok(dto);
            }));

        // GET /api/categories — the full taxonomy tree (Sprint 8, FR-008).
        categories.MapGet("", async (ListCategoriesHandler handler, HttpContext ctx, CancellationToken ct) =>
            await Guard(ctx, async () => Results.Ok(await handler.ExecuteAsync(ct))));

        // POST /api/categories — create a node (root when parentId omitted).
        categories.MapPost("", async (CreateCategoryBody body, CreateCategoryHandler handler, HttpContext ctx, CancellationToken ct) =>
            await Guard(ctx, async () =>
            {
                var dto = await handler.ExecuteAsync(new CreateCategoryCommand(body.Name, body.ParentId), ct);
                return Results.Created($"/api/categories/{dto.Id}", dto);
            }));

        // PATCH /api/categories/{id} — rename (system nodes refused).
        categories.MapPatch("/{id:guid}", async (Guid id, RenameCategoryBody body, RenameCategoryHandler handler, HttpContext ctx, CancellationToken ct) =>
            await Guard(ctx, async () =>
            {
                await handler.ExecuteAsync(new RenameCategoryCommand(id, body.Name), ct);
                return Results.NoContent();
            }));

        // DELETE /api/categories/{id} — refused while in use (FR-010).
        categories.MapDelete("/{id:guid}", async (Guid id, DeleteCategoryHandler handler, HttpContext ctx, CancellationToken ct) =>
            await Guard(ctx, async () =>
            {
                await handler.ExecuteAsync(new DeleteCategoryCommand(id), ct);
                return Results.NoContent();
            }));

        // GET /api/statuses — the fixed, system-defined set (Sprint 8, FR-009).
        statuses.MapGet("", async (ListStatusesHandler handler, HttpContext ctx, CancellationToken ct) =>
            await Guard(ctx, async () => Results.Ok(await handler.ExecuteAsync(ct))));
    }

    private static RouteGroupBuilder WithCatalogFlag(RouteGroupBuilder group)
    {
        group.AddEndpointFilter(async (ctx, next) =>
        {
            var features = ctx.HttpContext.RequestServices.GetRequiredService<IFeatureManager>();
            if (!await features.IsEnabledAsync("Catalog"))
                return Results.NotFound();
            return await next(ctx);
        });
        return group;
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
        catch (DuplicateFileNameException)
        {
            return ApiProblems.Make(ctx, StatusCodes.Status409Conflict,
                "catalog.file.duplicate_name", "A file with this name already exists in this folder.");
        }
        catch (FolderNotFoundException)
        {
            return ApiProblems.Make(ctx, StatusCodes.Status404NotFound,
                "catalog.folder.not_found", "The folder was not found.");
        }
        catch (FileEntryNotFoundException)
        {
            return ApiProblems.Make(ctx, StatusCodes.Status404NotFound,
                "catalog.file.not_found", "The file was not found.");
        }
        catch (UnknownReferenceException ex)
        {
            return ApiProblems.Make(ctx, StatusCodes.Status422UnprocessableEntity,
                "catalog.reference.unknown", ex.Message);
        }
        catch (CategoryNotFoundException)
        {
            return ApiProblems.Make(ctx, StatusCodes.Status404NotFound,
                "catalog.category.not_found", "The category was not found.");
        }
        catch (DuplicateCategoryNameException)
        {
            return ApiProblems.Make(ctx, StatusCodes.Status409Conflict,
                "catalog.category.duplicate_name", "A category with this name already exists at this level.");
        }
        catch (CategoryInUseException)
        {
            return ApiProblems.Make(ctx, StatusCodes.Status409Conflict,
                "catalog.category.in_use", "The category has children or is referenced by live files.");
        }
        catch (SystemCategoryException)
        {
            return ApiProblems.Make(ctx, StatusCodes.Status409Conflict,
                "catalog.category.system_node", "The category is a protected system node.");
        }
        catch (AccessDeniedException)
        {
            return ApiProblems.Make(ctx, StatusCodes.Status403Forbidden,
                "catalog.access.denied", "The required right is not granted.");
        }
        catch (DomainException ex)
        {
            return ApiProblems.Make(ctx, StatusCodes.Status400BadRequest, DomainErrorCode(ex), ex.Message);
        }
    }

    /// <summary>Maps a domain validation failure to the entity-specific stable code by the
    /// message's subject ("File name…", "Category…", "Folder…").</summary>
    private static string DomainErrorCode(DomainException ex)
    {
        var isDepth = ex.Message.Contains("depth", StringComparison.OrdinalIgnoreCase);
        if (ex.Message.StartsWith("Access", StringComparison.Ordinal))
            return "catalog.access.invalid_grant";
        if (ex.Message.StartsWith("Category", StringComparison.Ordinal))
            return isDepth ? "catalog.category.depth_exceeded" : "catalog.category.invalid_name";
        if (ex.Message.StartsWith("File", StringComparison.Ordinal))
            return "catalog.file.invalid_name";
        return isDepth ? "catalog.folder.depth_exceeded" : "catalog.folder.invalid_name";
    }
}
