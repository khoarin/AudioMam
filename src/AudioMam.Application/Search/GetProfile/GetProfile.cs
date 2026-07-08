using AudioMam.Application.Search.Mapping;
using AudioMam.Domain.Identity;
using AudioMam.Domain.Search.Ports;
using AudioMam.Domain.Search.ValueObjects;

namespace AudioMam.Application.Search.GetProfile;

public sealed record GetProfileQuery(Guid OwnerId, Guid ProfileId);

/// <summary>Get one profile's full definition to restore &amp; re-run (Sprint 14, feature 022 FR-014).</summary>
public sealed class GetProfileHandler(ISearchProfileRepository profiles)
{
    public async Task<SearchProfileDto> ExecuteAsync(GetProfileQuery query, CancellationToken ct)
    {
        var profile = await profiles.GetAsync(new UserId(query.OwnerId), new SearchProfileId(query.ProfileId), ct)
            ?? throw new ProfileNotFoundException(query.ProfileId);
        return profile.ToDto();
    }
}
