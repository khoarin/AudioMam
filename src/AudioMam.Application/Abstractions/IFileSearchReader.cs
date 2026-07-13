using AudioMam.Application.Catalog.Search;

namespace AudioMam.Application.Abstractions;

/// <summary>
/// One ranked search match (feature 021, extended for 022 data-model §1). Technology-neutral so a
/// future Elasticsearch adapter produces the same shape (research §6/§7). Browse-level fields
/// (<see cref="FileId"/>/<see cref="FolderId"/>/<see cref="FolderPath"/>/<see cref="Name"/>/
/// <see cref="StatusCode"/>) are always populated; read-level detail (title and the descriptive/media
/// columns) is null unless the actor may read the folder (detail withholding, FR-009). The reader
/// returns hits already ordered (relevance, or the requested sort), so ordering is internal to it.
/// </summary>
public sealed record SearchHit(
    Guid FileId,
    Guid FolderId,
    string FolderPath,
    string Name,
    string? Title,
    bool DetailPermitted,
    // Sprint 14 (feature 022) result columns. StatusCode is browse-level; the rest are read-level
    // (null for browse-only folders). Optional defaults keep pre-022 construction sites compiling.
    string? StatusCode = null,
    DateTimeOffset? ImportedAt = null,
    DateTimeOffset? AirAt = null,
    long? DurationMs = null,
    string? Format = null,
    string? Author = null,
    string? Editor = null,
    string? Source = null,
    IReadOnlyList<string>? Keywords = null,
    // Sprint 22 (feature 032): "audio" (default) or a virtual "edl" file (badge + edl-aware actions).
    string Kind = "audio");

/// <summary>
/// Query port for full-text search over file metadata (feature 021, widened for 022) — the
/// Elasticsearch swap seam (research §7). Declared in Application, implemented in Infrastructure
/// (constitution §VII: no ORM or SQL leaks). The contract expresses the boolean query as a neutral
/// <see cref="SearchQuery"/> (disjunctive normal form), the structured filters as
/// <see cref="SearchFilters"/>, the ordering as <see cref="SearchSort"/>, and visibility as folder-id
/// SETS with a bounded result — so a PostgreSQL adapter (now) or an Elastic adapter (later) can honor
/// the same semantics. Term/phrase matching is diacritic- and case-folded substring inside the adapter
/// (FR-003a/FR-007/FR-021).
/// </summary>
public interface IFileSearchReader
{
    /// <param name="query">The parsed boolean query (DNF); already normalized by the use case.</param>
    /// <param name="filters">Structured filters (name/title/date/duration) to intersect with the query.</param>
    /// <param name="sort">The result ordering; <see cref="SearchSort.Relevance"/> for the Sprint 13 default.</param>
    /// <param name="browsableFolderIds">Folders the actor may browse — a file appears only if its folder is here (FR-009).</param>
    /// <param name="readableFolderIds">Folders the actor may read — detail fields match/return, and read-level filters apply, only here (FR-009).</param>
    /// <param name="limit">Maximum hits to return; the adapter fetches one extra to detect "more exists" (FR-012).</param>
    Task<IReadOnlyList<SearchHit>> SearchAsync(
        SearchQuery query,
        SearchFilters filters,
        SearchSort sort,
        IReadOnlySet<Guid> browsableFolderIds,
        IReadOnlySet<Guid> readableFolderIds,
        int limit,
        CancellationToken ct);
}
