using System.Net;
using System.Net.Http.Json;
using FluentAssertions;
using Xunit;

namespace AudioMam.Tests.Observability;

public class ErrorHandlingTests : IClassFixture<TestWebAppFactory>
{
    private readonly TestWebAppFactory _factory;

    public ErrorHandlingTests(TestWebAppFactory factory) => _factory = factory;

    [Fact]
    public async Task Unhandled_error_returns_graceful_problem_with_code_and_correlation_id()
    {
        var client = _factory.CreateClient();

        var response = await client.GetAsync("/api/_test/boom");

        response.StatusCode.Should().Be(HttpStatusCode.InternalServerError);
        response.Headers.Should().ContainKey("X-Correlation-Id");

        var problem = await response.Content.ReadFromJsonAsync<ProblemDto>();
        problem.Should().NotBeNull();
        problem!.code.Should().Be("server.unexpected_error");
        problem.correlationId.Should().NotBeNullOrEmpty();
    }

    private sealed record ProblemDto(string? title, int status, string code, string? correlationId);
}
