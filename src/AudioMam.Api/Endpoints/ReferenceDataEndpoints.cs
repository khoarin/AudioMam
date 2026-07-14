using AudioMam.Application.Catalog.Categories;
using AudioMam.Application.Catalog.GetLanguages;
using static AudioMam.Api.Endpoints.EndpointExtensions;

namespace AudioMam.Api.Endpoints;

public sealed record CreateCategoryBody(string Name, Guid? ParentId);

public sealed record RenameCategoryBody(string Name);

/// <summary>
/// Catalog reference-data HTTP surface: the category taxonomy (list/create/rename/delete), the fixed
/// status set, and the language pick-list. These are global (no per-user owner). Rides the
/// <c>Catalog</c> group; languages additionally gated by the <c>Metadata</c> flag.
/// </summary>
public static class ReferenceDataEndpoints
{
    public static void MapReferenceDataEndpoints(this IEndpointRouteBuilder app)
    {
        var categories = WithCatalogFlag(app.MapGroup("/api/categories").RequireAuthorization());
        var statuses = WithCatalogFlag(app.MapGroup("/api/statuses").RequireAuthorization());
        var languages = WithCatalogFlag(app.MapGroup("/api/languages").RequireAuthorization());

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

        // GET /api/languages — Sprint 11: the fixed language pick-list for the AM form.
        WithMetadataFlag(languages.MapGet("",
            async (GetLanguagesHandler handler, HttpContext ctx, CancellationToken ct) =>
            await Guard(ctx, async () => Results.Ok(await handler.ExecuteAsync(ct)))));
    }
}
