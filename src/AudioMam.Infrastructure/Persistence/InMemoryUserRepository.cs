using AudioMam.Domain.Identity;
using AudioMam.Domain.Identity.Ports;

namespace AudioMam.Infrastructure.Persistence;

/// <summary>
/// Sprint 0 stub persistence: a single in-memory user. The real database and migrations arrive
/// at Sprint 4; this implements the domain port so callers do not change then.
/// </summary>
public sealed class InMemoryUserRepository : IUserRepository
{
    private readonly AuthorizedUser _user;

    public InMemoryUserRepository(string username) => _user = new AuthorizedUser(username);

    public AuthorizedUser? FindByUsername(string username)
        => string.Equals(username, _user.Username, StringComparison.Ordinal) ? _user : null;
}
