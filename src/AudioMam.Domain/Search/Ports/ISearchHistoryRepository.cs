using AudioMam.Domain.Identity;

namespace AudioMam.Domain.Search.Ports;

/// <summary>
/// Repository port for per-user search history (Sprint 14, feature 022). Owner-scoped (FR-016);
/// ordinary PostgreSQL persistence, outside the search-engine swap seam. The use case orchestrates the
/// dedupe-consecutive, prune, and bucketing rules; the port exposes the primitives they need.
/// </summary>
public interface ISearchHistoryRepository
{
    /// <summary>The owner's most-recent entry (for the consecutive-dedupe check, FR-017), or null.</summary>
    Task<SearchHistoryEntry?> GetMostRecentAsync(UserId owner, CancellationToken ct);

    Task AddAsync(SearchHistoryEntry entry, CancellationToken ct);

    /// <summary>Refresh an existing entry's timestamp — coalesces an identical consecutive search.</summary>
    Task TouchAsync(UserId owner, Guid id, DateTimeOffset executedAt, CancellationToken ct);

    /// <summary>Delete the owner's entries older than the cutoff (the 30-day aging, FR-017).</summary>
    Task PruneAsync(UserId owner, DateTimeOffset olderThan, CancellationToken ct);

    /// <summary>The owner's entries at or after <paramref name="since"/>, most-recent first (bucketing).</summary>
    Task<IReadOnlyList<SearchHistoryEntry>> ListSinceAsync(UserId owner, DateTimeOffset since, CancellationToken ct);

    Task ClearAsync(UserId owner, CancellationToken ct);
}
