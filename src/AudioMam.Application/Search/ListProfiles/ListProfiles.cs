using AudioMam.Application.Search.Mapping;
using AudioMam.Domain.Identity;
using AudioMam.Domain.Search.Ports;

namespace AudioMam.Application.Search.ListProfiles;

public sealed record ListProfilesQuery(Guid OwnerId);

/// <summary>The caller's saved profiles, most-recently-updated first (Sprint 14, feature 022 FR-014).
/// Definitions are tiny, so they travel with the list — the client can apply one without a second call.</summary>
public sealed class ListProfilesHandler(ISearchProfileRepository profiles)
{
    public async Task<IReadOnlyList<SearchProfileDto>> ExecuteAsync(ListProfilesQuery query, CancellationToken ct)
    {
        var list = await profiles.ListAsync(new UserId(query.OwnerId), ct);
        return list.Select(p => p.ToDto()).ToList();
    }
}
