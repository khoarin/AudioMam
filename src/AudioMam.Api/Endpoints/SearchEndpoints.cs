using System.Text.Json;
using AudioMam.Application.Catalog.Search;
using AudioMam.Application.Catalog.SearchFiles;
using AudioMam.Application.Search;
using AudioMam.Application.Search.ClearHistory;
using AudioMam.Application.Search.DeleteProfile;
using AudioMam.Application.Search.GetHistory;
using AudioMam.Application.Search.GetProfile;
using AudioMam.Application.Search.GetViewPreference;
using AudioMam.Application.Search.ListProfiles;
using AudioMam.Application.Search.RecordSearch;
using AudioMam.Application.Search.RenameProfile;
using AudioMam.Application.Search.SaveProfile;
using AudioMam.Application.Search.SetViewPreference;
using AudioMam.Domain;
using AudioMam.Domain.Identity.Ports;
using Microsoft.FeatureManagement;
using static AudioMam.Api.Endpoints.EndpointExtensions;

namespace AudioMam.Api.Endpoints;

public sealed record ResultSortBody(string Field, string Direction);

public sealed record ResultViewPreferenceBody(IReadOnlyList<string> Columns, ResultSortBody Sort);

public sealed record SaveProfileBody(string Name, JsonElement Definition);

public sealed record RenameProfileBody(string Name);

/// <summary>
/// Advanced-search HTTP surface for the per-user Search context (Sprint 14, feature 022): the standing
/// result-view preference and (later sprints' work) saved profiles and history. The whole group
/// requires an authenticated session and is gated behind the same <c>Search</c> feature flag as the
/// Sprint 13 quick search (404 when disabled, FR-018). Endpoints stay thin: translate HTTP ↔
/// commands/queries and map application failures to RFC 7807 problems with stable codes. The owner is
/// the current authenticated user.
/// </summary>
public static class SearchEndpoints
{
    public static void MapSearchEndpoints(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api/search").RequireAuthorization();

        group.AddEndpointFilter(async (ctx, next) =>
        {
            var features = ctx.HttpContext.RequestServices.GetRequiredService<IFeatureManager>();
            if (!await features.IsEnabledAsync("Search"))
                return Results.NotFound();
            return await next(ctx);
        });

        // GET /api/search?q= — Sprint 13 (feature 021), extended by Sprint 14 (feature 022) with
        // boolean operators in `q`, structured filters (name/title/date/duration), and a sort.
        // Permission-scoped; gated by BOTH the Catalog and Search flags (the group carries Search,
        // this endpoint adds Catalog — matching its former home on the catalog surface). Duration
        // arrives as whole seconds on the wire and converts to milliseconds for the domain (T016).
        // The catalog error mapping is preserved via the shared catalog Guard.
        WithCatalogFlag(group.MapGet("",
            async (string? q, string? nameContains, string? titleContains,
                   string? dateField, DateTimeOffset? dateFrom, DateTimeOffset? dateTo,
                   long? durationFromSec, long? durationToSec, string? sortField, string? sortDirection,
                   SearchFilesHandler handler, HttpContext ctx, IUserRepository users, CancellationToken ct) =>
            await EndpointExtensions.Guard(ctx, async () =>
            {
                var filters = SearchFilters.Create(
                    nameContains, titleContains, ParseDateField(dateField), dateFrom, dateTo,
                    ToMilliseconds(durationFromSec), ToMilliseconds(durationToSec));
                var sort = new SearchSort(ParseSortField(sortField), ParseSortDirection(sortDirection));
                return Results.Ok(await handler.ExecuteAsync(
                    new SearchFilesQuery(q, OwnerId(ctx, users), filters, sort), ct));
            })));

        // GET /api/search/preferences — the caller's standing result-view (columns + sort), or the
        // fixed default when none saved (FR-012).
        group.MapGet("/preferences",
            async (GetViewPreferenceHandler handler, HttpContext ctx, IUserRepository users, CancellationToken ct) =>
            await Guard(ctx, async () =>
                Results.Ok(await handler.ExecuteAsync(new GetViewPreferenceQuery(OwnerId(ctx, users)), ct))));

        // PUT /api/search/preferences — persist the caller's own column/sort choice (FR-012). Applying
        // a profile does NOT route here; a profile's layout is transient (FR-014).
        group.MapPut("/preferences",
            async (ResultViewPreferenceBody body, SetViewPreferenceHandler handler, HttpContext ctx, IUserRepository users, CancellationToken ct) =>
            await Guard(ctx, async () =>
            {
                var dto = await handler.ExecuteAsync(
                    new SetViewPreferenceCommand(
                        OwnerId(ctx, users), body.Columns, body.Sort.Field, body.Sort.Direction), ct);
                return Results.Ok(dto);
            }));

        // GET /api/search/profiles — the caller's saved profiles (private, per-user), newest first.
        group.MapGet("/profiles",
            async (ListProfilesHandler handler, HttpContext ctx, IUserRepository users, CancellationToken ct) =>
            await Guard(ctx, async () =>
                Results.Ok(await handler.ExecuteAsync(new ListProfilesQuery(OwnerId(ctx, users)), ct))));

        // POST /api/search/profiles — save a profile; re-using a name upserts it (FR-013).
        group.MapPost("/profiles",
            async (SaveProfileBody body, SaveProfileHandler handler, HttpContext ctx, IUserRepository users, CancellationToken ct) =>
            await Guard(ctx, async () =>
            {
                var dto = await handler.ExecuteAsync(
                    new SaveProfileCommand(OwnerId(ctx, users), body.Name, body.Definition.GetRawText()), ct);
                return Results.Ok(dto);
            }));

        // GET /api/search/profiles/{id} — one profile's full definition (restore & re-run).
        group.MapGet("/profiles/{id:guid}",
            async (Guid id, GetProfileHandler handler, HttpContext ctx, IUserRepository users, CancellationToken ct) =>
            await Guard(ctx, async () =>
                Results.Ok(await handler.ExecuteAsync(new GetProfileQuery(OwnerId(ctx, users), id), ct))));

        // PUT /api/search/profiles/{id} — rename a profile (definition unchanged).
        group.MapPut("/profiles/{id:guid}",
            async (Guid id, RenameProfileBody body, RenameProfileHandler handler, HttpContext ctx, IUserRepository users, CancellationToken ct) =>
            await Guard(ctx, async () =>
            {
                var dto = await handler.ExecuteAsync(
                    new RenameProfileCommand(OwnerId(ctx, users), id, body.Name), ct);
                return Results.Ok(dto);
            }));

        // DELETE /api/search/profiles/{id} — delete a profile (idempotent).
        group.MapDelete("/profiles/{id:guid}",
            async (Guid id, DeleteProfileHandler handler, HttpContext ctx, IUserRepository users, CancellationToken ct) =>
            await Guard(ctx, async () =>
            {
                await handler.ExecuteAsync(new DeleteProfileCommand(OwnerId(ctx, users), id), ct);
                return Results.NoContent();
            }));

        // GET /api/search/history — the caller's recent searches, bucketed Today / 7 days / 30 days.
        group.MapGet("/history",
            async (GetHistoryHandler handler, HttpContext ctx, IUserRepository users, CancellationToken ct) =>
            await Guard(ctx, async () =>
                Results.Ok(await handler.ExecuteAsync(new GetHistoryQuery(OwnerId(ctx, users)), ct))));

        // POST /api/search/history — record a committed search (dedupes an identical consecutive one).
        group.MapPost("/history",
            async (JsonElement definition, RecordSearchHandler handler, HttpContext ctx, IUserRepository users, CancellationToken ct) =>
            await Guard(ctx, async () =>
            {
                await handler.ExecuteAsync(new RecordSearchCommand(OwnerId(ctx, users), definition.GetRawText()), ct);
                return Results.NoContent();
            }));

        // DELETE /api/search/history — clear the caller's history.
        group.MapDelete("/history",
            async (ClearHistoryHandler handler, HttpContext ctx, IUserRepository users, CancellationToken ct) =>
            await Guard(ctx, async () =>
            {
                await handler.ExecuteAsync(new ClearHistoryCommand(OwnerId(ctx, users)), ct);
                return Results.NoContent();
            }));
    }

    // --- Sprint 14 (feature 022): advanced-search query-parameter parsing (non-fatal, FR-003/FR-006) ---

    private static SearchDateField? ParseDateField(string? value) => value?.ToLowerInvariant() switch
    {
        "import" => SearchDateField.Import,
        "air" => SearchDateField.Air,
        _ => null,   // unknown/absent ⇒ no date field (any date bounds are then dropped by Create)
    };

    private static SearchSortField ParseSortField(string? value) => value?.ToLowerInvariant() switch
    {
        "name" => SearchSortField.Name,
        "title" => SearchSortField.Title,
        "importdate" => SearchSortField.ImportDate,
        "airdate" => SearchSortField.AirDate,
        "duration" => SearchSortField.Duration,
        "format" => SearchSortField.Format,
        "status" => SearchSortField.Status,
        _ => SearchSortField.Relevance,   // unknown/absent ⇒ Sprint 13 relevance ordering
    };

    private static SearchSortDirection ParseSortDirection(string? value) =>
        string.Equals(value, "desc", StringComparison.OrdinalIgnoreCase)
            ? SearchSortDirection.Desc : SearchSortDirection.Asc;

    /// <summary>Whole seconds on the wire → milliseconds for the domain (T016 unit boundary).</summary>
    private static long? ToMilliseconds(long? seconds) => seconds is { } s ? s * 1000 : null;

    private static async Task<IResult> Guard(HttpContext ctx, Func<Task<IResult>> action)
    {
        try
        {
            return await action();
        }
        catch (ProfileNotFoundException)
        {
            return ApiProblems.Make(ctx, StatusCodes.Status404NotFound,
                "search.profile.not_found", "The search profile was not found.");
        }
        catch (DuplicateProfileNameException)
        {
            return ApiProblems.Make(ctx, StatusCodes.Status409Conflict,
                "search.profile.name_conflict", "A different profile already uses this name.");
        }
        catch (ProfileLimitReachedException)
        {
            return ApiProblems.Make(ctx, StatusCodes.Status409Conflict,
                "search.profile.limit_reached", "The maximum number of saved profiles has been reached.");
        }
        catch (DomainException ex)
        {
            return ApiProblems.Make(ctx, StatusCodes.Status400BadRequest, "search.invalid_request", ex.Message);
        }
    }
}
