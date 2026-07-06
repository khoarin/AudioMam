using AudioMam.Domain.Identity;

namespace AudioMam.Domain.Catalog.ValueObjects;

/// <summary>Action-level access rights on folders and the files they contain (FR-011).</summary>
public enum AccessRight
{
    Browse,
    Read,
    Write,
    Delete,
}

/// <summary>An immutable per-folder grant of one or more rights to a group (group-subject only
/// this sprint, FR-011). An empty rights set is invalid.</summary>
public sealed record AccessGrant
{
    public GroupId Group { get; }
    public IReadOnlySet<AccessRight> Rights { get; }

    private AccessGrant(GroupId group, IReadOnlySet<AccessRight> rights)
    {
        Group = group;
        Rights = rights;
    }

    public static AccessGrant Create(GroupId group, IEnumerable<AccessRight> rights)
    {
        var set = rights.ToHashSet();
        if (set.Count == 0)
            throw new DomainException("Access grant requires at least one right.");
        return new AccessGrant(group, set);
    }
}
