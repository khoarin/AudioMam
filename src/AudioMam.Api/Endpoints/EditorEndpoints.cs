using System.Text.Json;
using AudioMam.Application.Editor;
using AudioMam.Application.Editor.DeleteEdit;
using AudioMam.Application.Editor.GetEdit;
using AudioMam.Application.Editor.ListEdits;
using AudioMam.Application.Editor.RenameEdit;
using AudioMam.Application.Editor.SaveEdit;
using AudioMam.Domain;
using AudioMam.Domain.Identity.Ports;
using Microsoft.FeatureManagement;

namespace AudioMam.Api.Endpoints;

public sealed record SaveEditBody(string Name, JsonElement Document);

public sealed record RenameEditBody(string Name);

/// <summary>
/// Editor HTTP surface for the per-user Editor context (Sprint 15, feature 023): saved edits (EDL
/// documents). The whole group requires an authenticated session and is gated behind the <c>Editor</c>
/// feature flag (404 when disabled, FR-017), mirroring the Search endpoints. Endpoints stay thin:
/// translate HTTP ↔ commands/queries and map application failures to RFC 7807 problems with stable
/// codes. The owner is the current authenticated user; the EDL document is passed through verbatim.
/// </summary>
public static class EditorEndpoints
{
    public static void MapEditorEndpoints(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api/editor").RequireAuthorization();

        group.AddEndpointFilter(async (ctx, next) =>
        {
            var features = ctx.HttpContext.RequestServices.GetRequiredService<IFeatureManager>();
            if (!await features.IsEnabledAsync("Editor"))
                return Results.NotFound();
            return await next(ctx);
        });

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
        catch (EditNotFoundException)
        {
            return ApiProblems.Make(ctx, StatusCodes.Status404NotFound,
                "editor.edit.not_found", "The edit was not found.");
        }
        catch (DuplicateEditNameException)
        {
            return ApiProblems.Make(ctx, StatusCodes.Status409Conflict,
                "editor.edit.name_conflict", "A different edit already uses this name.");
        }
        catch (EditLimitReachedException)
        {
            return ApiProblems.Make(ctx, StatusCodes.Status409Conflict,
                "editor.edit.limit_reached", "The maximum number of saved edits has been reached.");
        }
        catch (DomainException ex)
        {
            return ApiProblems.Make(ctx, StatusCodes.Status400BadRequest, "editor.invalid_request", ex.Message);
        }
    }
}
