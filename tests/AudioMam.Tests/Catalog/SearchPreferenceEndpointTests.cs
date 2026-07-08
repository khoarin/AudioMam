using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using FluentAssertions;
using Xunit;

namespace AudioMam.Tests.Catalog;

/// <summary>
/// Sprint 14 T024 (feature 022) — the standing result-view preference endpoints against the running
/// API: the fixed default when none is stored, a persist → read round-trip, and validation of the
/// column/sort sets (FR-012). Gated behind the Search flag. Written first (Principle VIII).
/// </summary>
[Collection(CatalogDbCollection.Name)]
public sealed class SearchPreferenceEndpointTests(CatalogApiFactory factory) : IAsyncLifetime
{
    Task IAsyncLifetime.InitializeAsync() => factory.ResetAsync();

    Task IAsyncLifetime.DisposeAsync() => Task.CompletedTask;

    [Fact]
    public async Task Get_returns_the_fixed_default_when_none_is_stored()
    {
        var client = await factory.CreateAuthenticatedClientAsync();

        var response = await client.GetAsync("/api/search/preferences");

        var body = await response.Content.ReadAsStringAsync();
        response.IsSuccessStatusCode.Should().BeTrue(body);
        var root = JsonDocument.Parse(body).RootElement;
        root.GetProperty("columns").EnumerateArray().Select(c => c.GetString())
            .Should().Equal("name", "title", "folder");
        root.GetProperty("sort").GetProperty("field").GetString().Should().Be("relevance");
    }

    [Fact]
    public async Task Persisting_a_preference_round_trips()
    {
        var client = await factory.CreateAuthenticatedClientAsync();

        var put = await client.PutAsJsonAsync("/api/search/preferences", new
        {
            columns = new[] { "name", "duration", "airDate" },
            sort = new { field = "duration", direction = "desc" },
        });
        put.EnsureSuccessStatusCode();

        var root = JsonDocument.Parse(
            await (await client.GetAsync("/api/search/preferences")).Content.ReadAsStringAsync()).RootElement;
        root.GetProperty("columns").EnumerateArray().Select(c => c.GetString())
            .Should().Equal("name", "duration", "airDate");
        root.GetProperty("sort").GetProperty("field").GetString().Should().Be("duration");
        root.GetProperty("sort").GetProperty("direction").GetString().Should().Be("desc");
    }

    [Fact]
    public async Task An_unknown_column_is_rejected()
    {
        var client = await factory.CreateAuthenticatedClientAsync();

        var response = await client.PutAsJsonAsync("/api/search/preferences", new
        {
            columns = new[] { "not_a_column" },
            sort = new { field = "relevance", direction = "asc" },
        });

        response.StatusCode.Should().Be(HttpStatusCode.BadRequest);
    }
}
