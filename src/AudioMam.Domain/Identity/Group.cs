namespace AudioMam.Domain.Identity;

/// <summary>
/// Aggregate root: a named collection of users (FR-007) — both a metadata attribute of file
/// entries and the unit per-folder access rights are granted to (FR-011). Membership is owned by
/// the aggregate; add/remove are idempotent, and removing a member never touches content the
/// user owns. Groups are not deletable this sprint.
/// </summary>
public sealed class Group
{
    private readonly HashSet<UserId> _members;

    public GroupId Id { get; }
    public GroupName Name { get; }
    public IReadOnlySet<UserId> Members => _members;

    private Group(GroupId id, GroupName name, HashSet<UserId> members)
    {
        Id = id;
        Name = name;
        _members = members;
    }

    public static Group Create(GroupName name) => new(GroupId.New(), name, []);

    /// <summary>Rebuild from persisted state (Infrastructure rehydration only).</summary>
    public static Group Reconstitute(GroupId id, GroupName name, IEnumerable<UserId> members)
        => new(id, name, [.. members]);

    public void AddMember(UserId user) => _members.Add(user);

    public void RemoveMember(UserId user) => _members.Remove(user);
}
