namespace AudioMam.Domain.Identity.Ports;

/// <summary>Repository port for the <see cref="Group"/> aggregate (§VII); membership persists
/// with the aggregate. Groups are not deletable this sprint.</summary>
public interface IGroupRepository
{
    Task<Group?> GetAsync(GroupId id, CancellationToken ct);

    /// <summary>True if any group matches the case-insensitive, NFC-normalized key (FR-007).</summary>
    Task<bool> ExistsWithNameAsync(string comparisonKey, CancellationToken ct);

    Task<IReadOnlyList<Group>> GetAllAsync(CancellationToken ct);

    /// <summary>True if the user exists in the identity store (membership referential integrity).</summary>
    Task<bool> UserExistsAsync(UserId user, CancellationToken ct);

    /// <summary>The ids of every group the user belongs to (permission evaluation input, FR-012).</summary>
    Task<IReadOnlyList<GroupId>> GetMembershipsAsync(UserId user, CancellationToken ct);

    Task AddAsync(Group group, CancellationToken ct);

    /// <summary>Persist a mutated group (membership changes).</summary>
    Task UpdateAsync(Group group, CancellationToken ct);
}
