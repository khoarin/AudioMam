using AudioMam.Domain.Identity.Ports;

namespace AudioMam.Application.Auth;

/// <summary>Application use case: authenticate a sign-in request via the configured authenticator.</summary>
public sealed class SignInUseCase
{
    private readonly IAuthenticator _authenticator;

    public SignInUseCase(IAuthenticator authenticator) => _authenticator = authenticator;

    public AuthenticationResult Execute(string username, string password)
        => _authenticator.Authenticate(username, password);
}
