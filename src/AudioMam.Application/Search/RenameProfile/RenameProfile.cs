using AudioMam.Application.Abstractions;
using AudioMam.Application.Search.Mapping;
using AudioMam.Domain.Identity;
using AudioMam.Domain.Search.Ports;
using AudioMam.Domain.Search.ValueObjects;

namespace AudioMam.Application.Search.RenameProfile;

public sealed record RenameProfileCommand(Guid OwnerId, Guid ProfileId, string Name);

/// <summary>Rename a profile (Sprint 14, feature 022 FR-014); the definition is unchanged. Renaming
/// onto a name another of the owner's profiles already uses is a conflict (unlike save, which upserts).</summary>
public sealed class RenameProfileHandler(ISearchProfileRepository profiles, IUnitOfWork uow, TimeProvider clock)
{
    public async Task<SearchProfileDto> ExecuteAsync(RenameProfileCommand cmd, CancellationToken ct)
    {
        var owner = new UserId(cmd.OwnerId);
        var id = new SearchProfileId(cmd.ProfileId);
        var name = ProfileName.Create(cmd.Name);

        var profile = await profiles.GetAsync(owner, id, ct)
            ?? throw new ProfileNotFoundException(cmd.ProfileId);

        if (await profiles.ExistsWithNameAsync(owner, name.ComparisonKey, excludeId: id, ct))
            throw new DuplicateProfileNameException(name.Value);

        profile.Rename(name, clock.GetUtcNow());
        await profiles.UpdateAsync(profile, ct);
        await uow.SaveChangesAsync(ct);
        return profile.ToDto();
    }
}
