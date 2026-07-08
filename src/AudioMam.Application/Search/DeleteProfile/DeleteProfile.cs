using AudioMam.Application.Abstractions;
using AudioMam.Domain.Identity;
using AudioMam.Domain.Search.Ports;
using AudioMam.Domain.Search.ValueObjects;

namespace AudioMam.Application.Search.DeleteProfile;

public sealed record DeleteProfileCommand(Guid OwnerId, Guid ProfileId);

/// <summary>Delete a profile (Sprint 14, feature 022 FR-014). Idempotent and owner-scoped — deleting a
/// missing/foreign profile affects nothing.</summary>
public sealed class DeleteProfileHandler(ISearchProfileRepository profiles, IUnitOfWork uow)
{
    public async Task ExecuteAsync(DeleteProfileCommand cmd, CancellationToken ct)
    {
        await profiles.DeleteAsync(new UserId(cmd.OwnerId), new SearchProfileId(cmd.ProfileId), ct);
        await uow.SaveChangesAsync(ct);
    }
}
