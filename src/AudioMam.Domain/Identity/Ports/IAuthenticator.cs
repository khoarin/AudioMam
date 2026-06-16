namespace AudioMam.Domain.Identity.Ports;

/// <summary>Outcome of an authentication attempt.</summary>
public sealed record AuthenticationResult(bool Succeeded, string? Username)
{
    public static AuthenticationResult Success(string username) => new(true, username);

    public static AuthenticationResult Failure() => new(false, null);
}

/// <summary>
/// Pluggable authentication boundary. Sprint 0 uses a single hardcoded credential; this port
/// lets a future SSO/identity-provider implementation replace it without changing callers.
/// </summary>
public interface IAuthenticator
{
    AuthenticationResult Authenticate(string username, string password);
}
