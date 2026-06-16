using System.Security.Cryptography;
using System.Text;
using AudioMam.Domain.Identity.Ports;

namespace AudioMam.Infrastructure.Auth;

/// <summary>
/// Sprint 0 authenticator: validates against a single hardcoded username/password.
/// Implements the domain <see cref="IAuthenticator"/> port so it can later be swapped for SSO.
/// </summary>
public sealed class HardcodedAuthenticator : IAuthenticator
{
    private readonly string _username;
    private readonly string _password;
    private readonly IUserRepository _users;

    public HardcodedAuthenticator(string username, string password, IUserRepository users)
    {
        _username = username;
        _password = password;
        _users = users;
    }

    public AuthenticationResult Authenticate(string username, string password)
    {
        if (string.IsNullOrWhiteSpace(username) || string.IsNullOrWhiteSpace(password))
            return AuthenticationResult.Failure();

        var user = _users.FindByUsername(username);
        if (user is null)
            return AuthenticationResult.Failure();

        var passwordMatches = CryptographicOperations.FixedTimeEquals(
            Encoding.UTF8.GetBytes(password),
            Encoding.UTF8.GetBytes(_password));

        return passwordMatches && string.Equals(username, _username, StringComparison.Ordinal)
            ? AuthenticationResult.Success(user.Username)
            : AuthenticationResult.Failure();
    }
}
