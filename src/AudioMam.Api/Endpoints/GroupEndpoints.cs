using AudioMam.Application.Identity;
using AudioMam.Application.Identity.Groups;
using AudioMam.Domain;
using Microsoft.FeatureManagement;

namespace AudioMam.Api.Endpoints;

public sealed record CreateGroupBody(string Name);

/// <summary>
/// Group + membership HTTP surface (Sprint 8, FR-007). Open to any authorized user this sprint
/// (clarification 1 — administrator roles arrive with the multi-user work); gated behind the
/// <c>Catalog</c> feature flag like the rest of the catalog data surface.
/// </summary>
public static class GroupEndpoints
{
    public static void MapGroupEndpoints(this IEndpointRouteBuilder app)
    {
        var groups = app.MapGroup("/api/groups").RequireAuthorization();

        groups.AddEndpointFilter(async (ctx, next) =>
        {
            var features = ctx.HttpContext.RequestServices.GetRequiredService<IFeatureManager>();
            if (!await features.IsEnabledAsync("Catalog"))
                return Results.NotFound();
            return await next(ctx);
        });

        // GET /api/groups — all groups with membership.
        groups.MapGet("", async (ListGroupsHandler handler, HttpContext ctx, CancellationToken ct) =>
            await Guard(ctx, async () => Results.Ok(await handler.ExecuteAsync(ct))));

        // POST /api/groups — create a group.
        groups.MapPost("", async (CreateGroupBody body, CreateGroupHandler handler, HttpContext ctx, CancellationToken ct) =>
            await Guard(ctx, async () =>
            {
                var dto = await handler.ExecuteAsync(new CreateGroupCommand(body.Name), ct);
                return Results.Created($"/api/groups/{dto.Id}", dto);
            }));

        // PUT /api/groups/{id}/members/{userId} — add a member (idempotent).
        groups.MapPut("/{id:guid}/members/{userId:guid}", async (Guid id, Guid userId, AddGroupMemberHandler handler, HttpContext ctx, CancellationToken ct) =>
            await Guard(ctx, async () =>
            {
                await handler.ExecuteAsync(new AddGroupMemberCommand(id, userId), ct);
                return Results.NoContent();
            }));

        // DELETE /api/groups/{id}/members/{userId} — remove a member (idempotent).
        groups.MapDelete("/{id:guid}/members/{userId:guid}", async (Guid id, Guid userId, RemoveGroupMemberHandler handler, HttpContext ctx, CancellationToken ct) =>
            await Guard(ctx, async () =>
            {
                await handler.ExecuteAsync(new RemoveGroupMemberCommand(id, userId), ct);
                return Results.NoContent();
            }));
    }

    private static async Task<IResult> Guard(HttpContext ctx, Func<Task<IResult>> action)
    {
        try
        {
            return await action();
        }
        catch (GroupNotFoundException)
        {
            return ApiProblems.Make(ctx, StatusCodes.Status404NotFound,
                "identity.group.not_found", "The group was not found.");
        }
        catch (UserNotFoundException)
        {
            return ApiProblems.Make(ctx, StatusCodes.Status404NotFound,
                "identity.user.not_found", "The user was not found.");
        }
        catch (DuplicateGroupNameException)
        {
            return ApiProblems.Make(ctx, StatusCodes.Status409Conflict,
                "identity.group.duplicate_name", "A group with this name already exists.");
        }
        catch (DomainException ex)
        {
            return ApiProblems.Make(ctx, StatusCodes.Status400BadRequest,
                "identity.group.invalid_name", ex.Message);
        }
    }
}
