using System.Security.Cryptography;
using System.Text;
using AudioMam.Domain.Identity;
using AudioMam.Domain.Identity.Ports;

namespace AudioMam.Infrastructure.Persistence;

/// <summary>
/// Sprint 0 stub persistence: a single in-memory user. The user's <see cref="UserId"/> is derived
/// deterministically from the username so folder ownership stays stable across process restarts
/// (Sprint 3 persists folders by owner and lists a user's roots — the owner id must not change).
/// For username 'admin' the derived id equals the row seeded by V4 into identity.users
/// (<see cref="SeedIds.AdminUser"/>), so file-ownership foreign keys resolve (Sprint 8).
/// </summary>
public sealed class InMemoryUserRepository : IUserRepository
{
    private readonly AuthorizedUser _user;

    public InMemoryUserRepository(string username)
        => _user = new AuthorizedUser(username, DeterministicUserId(username), SeedIds.DefaultGroup);

    public AuthorizedUser? FindByUsername(string username)
        => string.Equals(username, _user.Username, StringComparison.Ordinal) ? _user : null;

    /// <summary>A stable, RFC-4122-shaped id from the username (SHA-256 → first 16 bytes).</summary>
    private static UserId DeterministicUserId(string username)
    {
        var hash = SHA256.HashData(Encoding.UTF8.GetBytes($"audiomam:user:{username}"));
        return new UserId(new Guid(hash.AsSpan(0, 16)));
    }
}
