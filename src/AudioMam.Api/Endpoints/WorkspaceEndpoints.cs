using System.Text.Json;
using AudioMam.Application.Shell;
using AudioMam.Application.Shell.CreateWorkspace;
using AudioMam.Application.Shell.DeleteWorkspace;
using AudioMam.Application.Shell.GetActiveWorkspace;
using AudioMam.Application.Shell.GetWorkspace;
using AudioMam.Application.Shell.ListWorkspaces;
using AudioMam.Application.Shell.SetActiveWorkspace;
using AudioMam.Application.Shell.SetDefaultWorkspace;
using AudioMam.Application.Shell.UpdateWorkspace;
using AudioMam.Domain;
using AudioMam.Domain.Identity.Ports;
using Microsoft.FeatureManagement;

namespace AudioMam.Api.Endpoints;

public sealed record CreateWorkspaceBody(string Name, JsonElement Snapshot);

public sealed record UpdateWorkspaceBody(string? Name, JsonElement? Snapshot);

public sealed record WorkspaceUiStateBody(
    Guid? ActiveWorkspaceId, bool ActiveIsBuiltin, string? BrowserDisplayMode = null);

/// <summary>
/// Workspaces HTTP surface (Sprint 7). The whole group requires an authenticated session and is
/// gated behind the <c>Workspaces</c> feature flag (404 when disabled). Endpoints stay thin:
/// translate HTTP ↔ commands/queries and map application failures to RFC 7807 problems with
/// stable codes the client localizes. The owner is the current authenticated user; the snapshot
/// envelope passes through as raw JSON (the server never interprets layout internals).
/// </summary>
public static class WorkspaceEndpoints
{
    public static void MapWorkspaceEndpoints(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api/workspaces").RequireAuthorization();

        group.AddEndpointFilter(async (ctx, next) =>
        {
            var features = ctx.HttpContext.RequestServices.GetRequiredService<IFeatureManager>();
            if (!await features.IsEnabledAsync("Workspaces"))
                return Results.NotFound();
            return await next(ctx);
        });

        // GET /api/workspaces — the current user's workspaces (summaries, no snapshots).
        group.MapGet("", async (ListWorkspacesHandler handler, HttpContext ctx, IUserRepository users, CancellationToken ct) =>
            await Guard(ctx, async () =>
            {
                var list = await handler.ExecuteAsync(new ListWorkspacesQuery(OwnerId(ctx, users)), ct);
                return Results.Ok(list);
            }));

        // POST /api/workspaces — save the current arrangement as a new named workspace.
        group.MapPost("", async (CreateWorkspaceBody body, CreateWorkspaceHandler handler, HttpContext ctx, IUserRepository users, CancellationToken ct) =>
            await Guard(ctx, async () =>
            {
                var dto = await handler.ExecuteAsync(
                    new CreateWorkspaceCommand(OwnerId(ctx, users), body.Name, body.Snapshot.GetRawText()), ct);
                return Results.Created($"/api/workspaces/{dto.Id}", dto);
            }));

        // NOTE: literal segments are mapped before /{id:guid}; the guid constraint keeps them safe
        // either way ("ui-state" is not a guid).

        // GET /api/workspaces/ui-state — the last-active pointer (drives the sign-in chain, FR-007).
        group.MapGet("/ui-state", async (GetActiveWorkspaceHandler handler, HttpContext ctx, IUserRepository users, CancellationToken ct) =>
            await Guard(ctx, async () =>
            {
                var state = await handler.ExecuteAsync(new GetActiveWorkspaceQuery(OwnerId(ctx, users)), ct);
                return Results.Ok(state);
            }));

        // PUT /api/workspaces/ui-state — record the active selection (last completed write wins, FR-013).
        group.MapPut("/ui-state", async (WorkspaceUiStateBody body, SetActiveWorkspaceHandler handler, HttpContext ctx, IUserRepository users, CancellationToken ct) =>
            await Guard(ctx, async () =>
            {
                await handler.ExecuteAsync(
                    new SetActiveWorkspaceCommand(
                        OwnerId(ctx, users), body.ActiveWorkspaceId, body.ActiveIsBuiltin, body.BrowserDisplayMode), ct);
                return Results.NoContent();
            }));

        // GET /api/workspaces/{id} — full workspace incl. snapshot (fetched on switch / sign-in).
        group.MapGet("/{id:guid}", async (Guid id, GetWorkspaceHandler handler, HttpContext ctx, IUserRepository users, CancellationToken ct) =>
            await Guard(ctx, async () =>
            {
                var dto = await handler.ExecuteAsync(new GetWorkspaceQuery(OwnerId(ctx, users), id), ct);
                return Results.Ok(dto);
            }));

        // PUT /api/workspaces/{id} — rename and/or replace the snapshot (update-in-place save).
        group.MapPut("/{id:guid}", async (Guid id, UpdateWorkspaceBody body, UpdateWorkspaceHandler handler, HttpContext ctx, IUserRepository users, CancellationToken ct) =>
            await Guard(ctx, async () =>
            {
                var dto = await handler.ExecuteAsync(
                    new UpdateWorkspaceCommand(OwnerId(ctx, users), id, body.Name, body.Snapshot?.GetRawText()), ct);
                return Results.Ok(dto);
            }));

        // DELETE /api/workspaces/{id} — permanent delete; the ui-state pointer degrades via the FK.
        group.MapDelete("/{id:guid}", async (Guid id, DeleteWorkspaceHandler handler, HttpContext ctx, IUserRepository users, CancellationToken ct) =>
            await Guard(ctx, async () =>
            {
                await handler.ExecuteAsync(new DeleteWorkspaceCommand(OwnerId(ctx, users), id), ct);
                return Results.NoContent();
            }));

        // PUT /api/workspaces/{id}/default — move the user's single default marker (idempotent).
        group.MapPut("/{id:guid}/default", async (Guid id, SetDefaultWorkspaceHandler handler, HttpContext ctx, IUserRepository users, CancellationToken ct) =>
            await Guard(ctx, async () =>
            {
                var summary = await handler.ExecuteAsync(new SetDefaultWorkspaceCommand(OwnerId(ctx, users), id), ct);
                return Results.Ok(summary);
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

    internal static async Task<IResult> Guard(HttpContext ctx, Func<Task<IResult>> action)
    {
        try
        {
            return await action();
        }
        catch (DuplicateWorkspaceNameException)
        {
            return ApiProblems.Make(ctx, StatusCodes.Status409Conflict,
                "workspaces.duplicate_name", "A workspace with this name already exists.");
        }
        catch (WorkspaceLimitReachedException)
        {
            return ApiProblems.Make(ctx, StatusCodes.Status409Conflict,
                "workspaces.limit_reached", "The maximum number of workspaces has been reached.");
        }
        catch (WorkspaceNotFoundException)
        {
            return ApiProblems.Make(ctx, StatusCodes.Status404NotFound,
                "workspaces.not_found", "The workspace was not found.");
        }
        catch (InvalidWorkspaceUpdateException)
        {
            return ApiProblems.Make(ctx, StatusCodes.Status400BadRequest,
                "workspaces.invalid_update", "An update must carry a new name, a new snapshot, or both.");
        }
        catch (DomainException ex)
        {
            // The snapshot arrives as bound JSON (always well-formed); the only snapshot-side
            // domain failure reachable over HTTP is the size cap. Everything else is the name.
            if (ex.Message.Contains("KB", StringComparison.Ordinal))
            {
                return ApiProblems.Make(ctx, StatusCodes.Status413PayloadTooLarge,
                    "workspaces.snapshot_too_large", ex.Message);
            }

            return ApiProblems.Make(ctx, StatusCodes.Status400BadRequest,
                "workspaces.invalid_name", ex.Message);
        }
    }
}
