using System.Net;
using System.Net.Http.Json;
using FluentAssertions;
using Xunit;

namespace AudioMam.Tests.Auth;

public class LoginEndpointTests : IClassFixture<TestWebAppFactory>
{
    private readonly TestWebAppFactory _factory;

    public LoginEndpointTests(TestWebAppFactory factory) => _factory = factory;

    [Fact]
    public async Task Login_with_valid_credentials_returns_204_and_sets_cookie()
    {
        var client = _factory.CreateClient();

        var response = await client.PostAsJsonAsync("/api/auth/login",
            new { username = TestWebAppFactory.Username, password = TestWebAppFactory.Password });

        response.StatusCode.Should().Be(HttpStatusCode.NoContent);
        response.Headers.Should().ContainKey("Set-Cookie");
    }

    [Fact]
    public async Task Login_with_invalid_credentials_returns_401()
    {
        var client = _factory.CreateClient();

        var response = await client.PostAsJsonAsync("/api/auth/login",
            new { username = TestWebAppFactory.Username, password = "wrong" });

        response.StatusCode.Should().Be(HttpStatusCode.Unauthorized);
    }

    [Fact]
    public async Task Login_with_missing_fields_returns_400()
    {
        var client = _factory.CreateClient();

        var response = await client.PostAsJsonAsync("/api/auth/login",
            new { username = "", password = "" });

        response.StatusCode.Should().Be(HttpStatusCode.BadRequest);
    }
}
