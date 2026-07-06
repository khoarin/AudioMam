using AudioMam.Application.Abstractions;
using AudioMam.Domain.Catalog;
using AudioMam.Domain.Catalog.Ports;
using AudioMam.Domain.Catalog.ValueObjects;
using AudioMam.Domain.Identity;
using AudioMam.Domain.Identity.Ports;

namespace AudioMam.Application.Catalog.FolderAccess;

/// <summary>Loads the policy inputs (memberships + ancestor grant chain) and delegates the
/// decision to the pure <see cref="FolderAccessPolicy"/> domain service. Owner short-circuits
/// without I/O (owner ⇒ allow, FR-012).</summary>
public sealed class FolderAccessEvaluator(IFolderAccessReader access, IGroupRepository groups)
    : IFolderAccessEvaluator
{
    public async Task<IReadOnlySet<AccessRight>> GetEffectiveRightsAsync(
        UserId actor, Folder folder, CancellationToken ct)
    {
        if (actor == folder.OwnerId)
            return FolderAccessPolicy.FullRights;

        var memberships = await groups.GetMembershipsAsync(actor, ct);
        var chain = await access.GetGrantsChainAsync(folder.Id, ct);
        return FolderAccessPolicy.EffectiveRights(actor, folder.OwnerId, memberships, chain);
    }
}
