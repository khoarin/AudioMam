using AudioMam.Domain.Catalog.ValueObjects;
using AudioMam.Domain.Identity;

namespace AudioMam.Domain.Catalog;

/// <summary>
/// Domain service (pure — no I/O): effective-rights evaluation for (actor, folder) per
/// FR-011/FR-012 and research §4. Owner ⇒ full rights; otherwise the FIRST folder walking from
/// the target toward the root that carries any explicit grants decides — explicit grants REPLACE
/// inherited ones for the subtree; at the deciding folder the actor holds the union of the grants
/// of every group they belong to; with no deciding folder, non-owners are denied.
/// </summary>
public static class FolderAccessPolicy
{
    public static readonly IReadOnlySet<AccessRight> FullRights = new HashSet<AccessRight>
    {
        AccessRight.Browse, AccessRight.Read, AccessRight.Write, AccessRight.Delete,
    };

    private static readonly IReadOnlySet<AccessRight> None = new HashSet<AccessRight>();

    /// <param name="grantsFolderToRoot">Explicit grant sets ordered from the target folder up to
    /// the root (each element = one folder's explicit grants, possibly empty).</param>
    public static IReadOnlySet<AccessRight> EffectiveRights(
        UserId actor,
        UserId owner,
        IReadOnlyCollection<GroupId> memberships,
        IEnumerable<IReadOnlyCollection<AccessGrant>> grantsFolderToRoot)
    {
        if (actor == owner)
            return FullRights;

        var deciding = grantsFolderToRoot.FirstOrDefault(static level => level.Count > 0);
        if (deciding is null)
            return None;

        var membershipSet = memberships.ToHashSet();
        var union = deciding
            .Where(grant => membershipSet.Contains(grant.Group))
            .SelectMany(grant => grant.Rights)
            .ToHashSet();
        return union;
    }
}
