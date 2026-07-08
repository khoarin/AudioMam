using AudioMam.Domain.Identity;
using AudioMam.Domain.Search.ValueObjects;

namespace AudioMam.Domain.Search.Ports;

/// <summary>
/// Repository port for the <see cref="SearchProfile"/> aggregate (Sprint 14, feature 022). Declared in
/// Domain, Dapper adapter in Infrastructure. Every operation is owner-scoped — a profile is never
/// visible to another user (FR-015). Ordinary PostgreSQL persistence, outside the search-engine swap seam.
/// </summary>
public interface ISearchProfileRepository
{
    Task<SearchProfile?> GetAsync(UserId owner, SearchProfileId id, CancellationToken ct);

    /// <summary>The owner's profiles, most-recently-updated first (the profile list, FR-014).</summary>
    Task<IReadOnlyList<SearchProfile>> ListAsync(UserId owner, CancellationToken ct);

    Task<int> CountAsync(UserId owner, CancellationToken ct);

    /// <summary>The owner's profile matching the case-insensitive <paramref name="comparisonKey"/>,
    /// or null — used to upsert on save (FR-013).</summary>
    Task<SearchProfile?> FindByNameAsync(UserId owner, string comparisonKey, CancellationToken ct);

    /// <summary>True if a DIFFERENT profile of this owner already uses the name (rename collision).</summary>
    Task<bool> ExistsWithNameAsync(UserId owner, string comparisonKey, SearchProfileId excludeId, CancellationToken ct);

    Task AddAsync(SearchProfile profile, CancellationToken ct);

    Task UpdateAsync(SearchProfile profile, CancellationToken ct);

    Task DeleteAsync(UserId owner, SearchProfileId id, CancellationToken ct);
}
