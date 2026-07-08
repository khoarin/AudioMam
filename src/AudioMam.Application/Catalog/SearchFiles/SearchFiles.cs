using AudioMam.Application.Abstractions;
using AudioMam.Application.Catalog.Search;
using AudioMam.Domain.Catalog.Ports;
using AudioMam.Domain.Catalog.ValueObjects;
using AudioMam.Domain.Identity;

namespace AudioMam.Application.Catalog.SearchFiles;

public sealed record SearchFilesQuery(string? Query, Guid ActorId);

/// <summary>
/// Quick full-text search across the catalog (feature 021). Parses and gates the query (FR-013),
/// resolves the actor's browsable/readable folder scope from the one visibility authority
/// (<see cref="IFolderAccessEvaluator"/>, FR-009 — search adds no new access), delegates matching to
/// the swappable <see cref="IFileSearchReader"/> port, and returns the top 25 plus a "more exists"
/// flag (FR-012). It holds no SQL and no aggregate — a read model, not a mutation (constitution §VI).
/// </summary>
public sealed class SearchFilesHandler(
    IFolderRepository folders, IFolderAccessEvaluator access, IFileSearchReader search)
{
    /// <summary>Top-N shown; the reader fetches one extra to detect "more" (FR-012).</summary>
    public const int ResultLimit = 25;

    public async Task<SearchResponseDto> ExecuteAsync(SearchFilesQuery query, CancellationToken ct)
    {
        var text = SearchQueryText.Parse(query.Query);
        if (!text.MeetsMinimumLength)
            throw new SearchQueryTooShortException(SearchQueryText.MinimumLength);
        if (!text.HasQuery)
            return new SearchResponseDto([], HasMore: false);

        var (browsable, readable) = await ResolveScopeAsync(new UserId(query.ActorId), ct);
        if (browsable.Count == 0)
            return new SearchResponseDto([], HasMore: false);

        var hits = await search.SearchAsync(text.Terms, browsable, readable, ResultLimit, ct);
        var results = hits
            .Take(ResultLimit)
            .Select(h => new SearchResultDto(h.FileId, h.FolderId, h.Name, h.Title, h.FolderPath))
            .ToList();

        return new SearchResponseDto(results, HasMore: hits.Count > ResultLimit);
    }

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
