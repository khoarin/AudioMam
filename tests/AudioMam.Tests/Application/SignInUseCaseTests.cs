using AudioMam.Application.Auth;
using AudioMam.Domain.Identity.Ports;
using FluentAssertions;
using Xunit;

namespace AudioMam.Tests.Application;

public class SignInUseCaseTests
{
    private sealed class StubAuthenticator(AuthenticationResult result) : IAuthenticator
    {
        public int Calls { get; private set; }

        public AuthenticationResult Authenticate(string username, string password)
        {
            Calls++;
            return result;
        }
    }

    [Fact]
    public void Delegates_to_the_authenticator_and_returns_its_result()
    {
        var stub = new StubAuthenticator(AuthenticationResult.Success("admin"));
        var useCase = new SignInUseCase(stub);

        var result = useCase.Execute("admin", "pw");

        result.Succeeded.Should().BeTrue();
        result.Username.Should().Be("admin");
        stub.Calls.Should().Be(1);
    }

    [Fact]
    public void Returns_failure_when_authentication_fails()
    {
        var useCase = new SignInUseCase(new StubAuthenticator(AuthenticationResult.Failure()));
        useCase.Execute("admin", "bad").Succeeded.Should().BeFalse();
    }
}
