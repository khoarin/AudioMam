namespace AudioMam.Domain.Identity;

/// <summary>
/// Identity aggregate root: the single account permitted to sign in during Sprint 0.
/// </summary>
public sealed class AuthorizedUser
{
    public string Username { get; }

    public AuthorizedUser(string username)
    {
        if (string.IsNullOrWhiteSpace(username))
            throw new ArgumentException("Username is required.", nameof(username));

        Username = username;
    }
}
