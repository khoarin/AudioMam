using System.Net;
using System.Net.Http.Json;
using FluentAssertions;
using Xunit;

namespace AudioMam.Tests.Sample;

public class SampleEndpointTests : IClassFixture<TestWebAppFactory>
{
    private readonly TestWebAppFactory _factory;

    public SampleEndpointTests(TestWebAppFactory factory) => _factory = factory;

    [Fact]
    public async Task Sample_without_session_returns_401()
    {
        var client = _factory.CreateClient();

        var response = await client.GetAsync("/api/sample");

        response.StatusCode.Should().Be(HttpStatusCode.Unauthorized);
    }

    [Fact]
    public async Task Sample_with_active_session_returns_200_and_valid_result()
    {
        var client = _factory.CreateClient();

        var login = await client.PostAsJsonAsync("/api/auth/login",
            new { username = TestWebAppFactory.Username, password = TestWebAppFactory.Password });
        login.StatusCode.Should().Be(HttpStatusCode.NoContent);

        var response = await client.GetAsync("/api/sample");

        response.StatusCode.Should().Be(HttpStatusCode.OK);
        var body = await response.Content.ReadFromJsonAsync<SampleDto>();
        body.Should().NotBeNull();
        body!.value.Should().NotBeNullOrEmpty();
        body.correlationId.Should().NotBeNullOrEmpty();
    }

    private sealed record SampleDto(string value, DateTimeOffset generatedAt, string correlationId);
}
