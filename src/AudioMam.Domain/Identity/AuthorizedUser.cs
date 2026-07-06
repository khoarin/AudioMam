namespace AudioMam.Domain.Identity;

/// <summary>
/// Identity aggregate root: the single account permitted to sign in during Sprint 0.
/// </summary>
public sealed class AuthorizedUser
{
    public string Username { get; }

    /// <summary>Stable identity used for ownership of folders/files (Sprint 1).</summary>
    public UserId Id { get; }

    /// <summary>The user's primary group — the default group applied to file entries the user
    /// creates without specifying one (Sprint 8, FR-007). Null until a group is assigned
    /// (the seeded account always carries one).</summary>
    public GroupId? PrimaryGroupId { get; }

    public AuthorizedUser(string username, UserId? id = null, GroupId? primaryGroupId = null)
    {
        if (string.IsNullOrWhiteSpace(username))
            throw new DomainException("Username is required.");

        Username = username;
        Id = id ?? UserId.New();
        PrimaryGroupId = primaryGroupId;
    }
}
