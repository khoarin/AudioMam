using AudioMam.Domain;
using AudioMam.Domain.Identity;
using FluentAssertions;
using Xunit;

namespace AudioMam.Tests.Domain;

public class AuthorizedUserTests
{
    [Fact]
    public void Constructs_with_a_valid_username()
    {
        var user = new AuthorizedUser("admin");
        user.Username.Should().Be("admin");
    }

    [Theory]
    [InlineData("")]
    [InlineData("   ")]
    public void Rejects_blank_username_with_domain_exception(string username)
    {
        var act = () => new AuthorizedUser(username);
        act.Should().Throw<DomainException>();
    }
}
