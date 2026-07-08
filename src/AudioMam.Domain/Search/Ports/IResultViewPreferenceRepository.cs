using AudioMam.Domain.Identity;

namespace AudioMam.Domain.Search.Ports;

/// <summary>
/// Repository port for the per-user <see cref="ResultViewPreference"/> (declared in Domain, Dapper
/// adapter in Infrastructure). One row per user, owner-scoped; a profile apply never writes here
/// (FR-014). Persists on PostgreSQL regardless of the search engine (outside the ES swap seam).
/// </summary>
public interface IResultViewPreferenceRepository
{
    /// <summary>The owner's stored preference, or null when never set (the caller falls back to
    /// <see cref="ResultViewPreference.Default"/>).</summary>
    Task<ResultViewPreference?> GetAsync(UserId owner, CancellationToken ct);

    /// <summary>Upsert the owner's standing preference (last completed write wins).</summary>
    Task SetAsync(UserId owner, ResultViewPreference preference, CancellationToken ct);
}
