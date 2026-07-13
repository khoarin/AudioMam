using AudioMam.Application.Abstractions;
using AudioMam.Application.Catalog.Search;
using AudioMam.Domain.Catalog.Ports;
using AudioMam.Domain.Catalog.ValueObjects;
using AudioMam.Domain.Identity;

namespace AudioMam.Application.Catalog.SearchFiles;

/// <param name="Query">Raw query text, possibly with boolean operators/phrases (feature 022 FR-001).</param>
/// <param name="Filters">Structured filters; null ⇒ none (FR-005).</param>
/// <param name="Sort">Result ordering; null ⇒ relevance (FR-011).</param>
public sealed record SearchFilesQuery(
    string? Query,
    Guid ActorId,
    SearchFilters? Filters = null,
    SearchSort? Sort = null);

/// <summary>
/// Advanced full-text search across the catalog (feature 021, extended for 022). Parses the boolean
/// query (FR-001–FR-004) and gates the 3-char minimum on real query text only — a filters-only search
/// is valid (FR-013/FR-008). Resolves the actor's browsable/readable folder scope from the one
/// visibility authority (<see cref="IFolderAccessEvaluator"/>, FR-009 — search adds no new access),
/// delegates matching/filtering/sorting to the swappable <see cref="IFileSearchReader"/> port, and
/// returns the top 25 plus a "more exists" flag (FR-012). It holds no SQL and no aggregate — a read
/// model, not a mutation (constitution §VI).
/// </summary>
public sealed class SearchFilesHandler(
    IFolderRepository folders, IFolderAccessEvaluator access, IFileSearchReader search)
{
    /// <summary>Top-N shown; the reader fetches one extra to detect "more" (FR-012).</summary>
    public const int ResultLimit = 25;

    public async Task<SearchResponseDto> ExecuteAsync(SearchFilesQuery query, CancellationToken ct)
    {
        var text = SearchQuery.Parse(query.Query);
        var filters = query.Filters ?? SearchFilters.None;
        var sort = query.Sort ?? SearchSort.Relevance;

        // The 3-character minimum applies only when real query text was supplied (FR-013); the
        // as-you-type client gates first, this covers direct/API callers. A filters-only search is valid.
        var queryProvided = !string.IsNullOrWhiteSpace(query.Query);
        if (queryProvided && text.HasQuery && !text.MeetsMinimumLength)
            throw new SearchQueryTooShortException(SearchQuery.MinimumLength);

        // Nothing to search on, or an inverted range that matches nothing (FR-006/FR-007) → empty.
        if ((!text.HasQuery && !filters.IsActive) || filters.MatchesNothing)
            return new SearchResponseDto([], HasMore: false);

        var (browsable, readable) = await ResolveScopeAsync(new UserId(query.ActorId), ct);
        if (browsable.Count == 0)
            return new SearchResponseDto([], HasMore: false);

        var hits = await search.SearchAsync(text, filters, sort, browsable, readable, ResultLimit, ct);
        var results = hits.Take(ResultLimit).Select(Map).ToList();

        return new SearchResponseDto(results, HasMore: hits.Count > ResultLimit);
    }

    private static SearchResultDto Map(SearchHit h) => new(
        h.FileId, h.FolderId, h.Name, h.Title, h.FolderPath,
        h.StatusCode, h.ImportedAt, h.AirAt, h.DurationMs, h.Format,
        h.Author, h.Editor, h.Source, h.Keywords, h.Kind);

    /// <summary>Walk every live folder (single-tenant tree) and keep those the actor may browse;
    /// the read right additionally marks a folder as detail-readable (FR-009). Folder counts are
    /// tiny (depth ≤ 3), so evaluating rights per folder per query is cheap.</summary>
    private async Task<(IReadOnlySet<Guid> Browsable, IReadOnlySet<Guid> Readable)> ResolveScopeAsync(
        UserId actor, CancellationToken ct)
    {
        var browsable = new HashSet<Guid>();
        var readable = new HashSet<Guid>();

        foreach (var folder in await folders.GetAllAsync(ct))
        {
            var rights = await access.GetEffectiveRightsAsync(actor, folder, ct);
            if (!rights.Contains(AccessRight.Browse))
                continue;

            browsable.Add(folder.Id.Value);
            if (rights.Contains(AccessRight.Read))
                readable.Add(folder.Id.Value);
        }

        return (browsable, readable);
    }
}
