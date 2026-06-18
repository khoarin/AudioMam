using AudioMam.Infrastructure.Auth;
using AudioMam.Infrastructure.Persistence;
using FluentAssertions;
using Xunit;

namespace AudioMam.Tests.Infrastructure;

public class HardcodedAuthenticatorTests
{
    private static HardcodedAuthenticator Create(string user = "admin", string pass = "pw-test")
        => new(user, pass, new InMemoryUserRepository(user));

    [Fact]
    public void Succeeds_with_correct_credentials()
    {
        var result = Create().Authenticate("admin", "pw-test");
        result.Succeeded.Should().BeTrue();
        result.Username.Should().Be("admin");
    }

    [Fact]
    public void Fails_with_wrong_password()
    {
        Create().Authenticate("admin", "wrong").Succeeded.Should().BeFalse();
    }

    [Fact]
    public void Fails_for_unknown_user()
    {
        Create().Authenticate("nobody", "pw-test").Succeeded.Should().BeFalse();
    }

    [Theory]
    [InlineData("", "pw-test")]
    [InlineData("admin", "")]
    public void Fails_on_blank_input(string user, string pass)
    {
        Create().Authenticate(user, pass).Succeeded.Should().BeFalse();
    }
}
