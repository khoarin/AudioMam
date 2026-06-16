namespace AudioMam.Domain.Identity.Ports;

/// <summary>Domain port for resolving authorized users.</summary>
public interface IUserRepository
{
    AuthorizedUser? FindByUsername(string username);
}
