namespace AudioMam.Application.Abstractions;

/// <summary>
/// One ranked search match (feature 021, data-model §1). Technology-neutral so a future
/// Elasticsearch adapter can produce the same shape (research §6). The reader returns hits already
/// ordered by relevance, so ranking is internal to the adapter and not exposed here.
/// </summary>
/// <param name="FileId">The matching file entry.</param>
/// <param name="FolderId">Its containing folder — for navigation and the result row.</param>
/// <param name="FolderPath">Human-readable containing-folder label for the result row (FR-005).</param>
/// <param name="Name">Always present (visible at browse level).</param>
/// <param name="Title">Present only when the folder is readable; withheld (null) otherwise (FR-009).</param>
/// <param name="DetailPermitted">Whether the actor has the read right on the folder (detail withholding).</param>
public sealed record SearchHit(
    Guid FileId,
    Guid FolderId,
    string FolderPath,
    string Name,
    string? Title,
    bool DetailPermitted);

/// <summary>
/// Query port for full-text search over file metadata (feature 021) — the Elasticsearch swap seam
/// (research §6). Declared in Application, implemented in Infrastructure (constitution §VII: no ORM
/// or SQL leaks across the boundary). The contract expresses visibility as folder-id SETS and a
/// bounded result, so a PostgreSQL adapter (now) or an Elastic adapter (later) can honor the same
/// semantics. Terms are ANDed (all must match, FR-003); matching is diacritic- and case-folded
/// substring (FR-003a/FR-007) inside the adapter.
/// </summary>
public interface IFileSearchReader
{
    /// <param name="terms">Query terms (all must match); already trimmed/normalized by the use case.</param>
    /// <param name="browsableFolderIds">Folders the actor may browse — a file appears only if its folder is here (FR-009).</param>
    /// <param name="readableFolderIds">Folders the actor may read — detail fields match, and the title is returned, only here (FR-009).</param>
    /// <param name="limit">Maximum hits to return; the adapter fetches one extra to detect "more exists" (FR-012).</param>
    Task<IReadOnlyList<SearchHit>> SearchAsync(
        IReadOnlyList<string> terms,
        IReadOnlySet<Guid> browsableFolderIds,
        IReadOnlySet<Guid> readableFolderIds,
        int limit,
        CancellationToken ct);
}
