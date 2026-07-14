using AudioMam.Application.Catalog.ListTrash;
using AudioMam.Application.Catalog.RemoveFileLink;
using AudioMam.Domain.Identity.Ports;
using static AudioMam.Api.Endpoints.EndpointExtensions;

namespace AudioMam.Api.Endpoints;

/// <summary>
/// Catalog trash + link-appearance HTTP surface (Sprint 10): list the actor's trashed files and
/// remove a link appearance. Rides the <c>Catalog</c> group and the <c>FileOps</c> flag.
/// </summary>
public static class TrashLinkEndpoints
{
    public static void MapTrashLinkEndpoints(this IEndpointRouteBuilder app)
    {
        var trash = WithCatalogFlag(app.MapGroup("/api/trash").RequireAuthorization());
        var links = WithCatalogFlag(app.MapGroup("/api/links").RequireAuthorization());

        // GET /api/trash — Sprint 10: the trashed files the actor may see (delete right on the
        // original folder governs visibility). Gated by the FileOps flag.
        WithFileOpsFlag(trash.MapGet("",
            async (ListTrashHandler handler, HttpContext ctx, IUserRepository users, CancellationToken ct) =>
            await Guard(ctx, async () =>
                Results.Ok(await handler.ExecuteAsync(new ListTrashQuery(OwnerId(ctx, users)), ct)))));

        // DELETE /api/links/{id} — Sprint 10 US5: remove a link appearance (write on its folder).
        WithFileOpsFlag(links.MapDelete("/{id:guid}",
            async (Guid id, RemoveFileLinkHandler handler, HttpContext ctx, IUserRepository users, CancellationToken ct) =>
            await Guard(ctx, async () =>
            {
                await handler.ExecuteAsync(new RemoveFileLinkCommand(id, OwnerId(ctx, users)), ct);
                return Results.NoContent();
            })));
    }
}
