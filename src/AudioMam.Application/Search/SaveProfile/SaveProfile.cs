using AudioMam.Application.Abstractions;
using AudioMam.Application.Search.Mapping;
using AudioMam.Domain.Identity;
using AudioMam.Domain.Search;
using AudioMam.Domain.Search.Ports;
using AudioMam.Domain.Search.ValueObjects;

namespace AudioMam.Application.Search.SaveProfile;

public sealed record SaveProfileCommand(Guid OwnerId, string Name, string DefinitionJson);

/// <summary>
/// Save a configured search as a named profile (Sprint 14, feature 022 FR-013). The name is unique per
/// owner: saving under an existing name UPSERTS — the matched profile's definition is replaced in place
/// rather than creating a duplicate. A brand-new name creates a profile, subject to the per-user cap.
/// </summary>
public sealed class SaveProfileHandler(ISearchProfileRepository profiles, IUnitOfWork uow, TimeProvider clock)
{
    public async Task<SearchProfileDto> ExecuteAsync(SaveProfileCommand cmd, CancellationToken ct)
    {
        var name = ProfileName.Create(cmd.Name);
        var definition = SearchDefinition.Create(cmd.DefinitionJson);
        var owner = new UserId(cmd.OwnerId);
        var now = clock.GetUtcNow();

        var existing = await profiles.FindByNameAsync(owner, name.ComparisonKey, ct);
        if (existing is not null)
        {
            existing.ReplaceDefinition(definition, now);
            await profiles.UpdateAsync(existing, ct);
            await uow.SaveChangesAsync(ct);
            return existing.ToDto();
        }

        if (await profiles.CountAsync(owner, ct) >= SearchProfile.MaxPerUser)
            throw new ProfileLimitReachedException(SearchProfile.MaxPerUser);

        var profile = SearchProfile.Create(name, owner, definition, now);
        await profiles.AddAsync(profile, ct);
        await uow.SaveChangesAsync(ct);
        return profile.ToDto();
    }
}
