namespace AudioMam.Domain.Identity;

/// <summary>
/// Identity aggregate root: the single account permitted to sign in during Sprint 0.
/// </summary>
public sealed class AuthorizedUser
{
    public string Username { get; }

    /// <summary>Stable identity used for ownership of folders/files (Sprint 1).</summary>
    public UserId Id { get; }

    public AuthorizedUser(string username, UserId? id = null)
    {
        if (string.IsNullOrWhiteSpace(username))
            throw new DomainException("Username is required.");

        Username = username;
        Id = id ?? UserId.New();
    }
}
