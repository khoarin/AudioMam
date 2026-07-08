using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using FluentAssertions;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.Configuration;
using Xunit;

namespace AudioMam.Tests.Catalog;

/// <summary>
/// Sprint 13 T012 (feature 021) — contract tests for <c>GET /api/search</c>: the 200 response shape
/// (results + hasMore), finding a file by its metadata, the 3-character minimum (400
/// <c>catalog.search.query_too_short</c>), and the 401 for an anonymous caller. Written first
/// (Principle VIII). Flag-off (404) is covered by <see cref="SearchFlagOffTests"/>.
/// </summary>
[Collection(CatalogDbCollection.Name)]
public sealed class SearchEndpointTests(CatalogApiFactory factory) : IAsyncLifetime
{
    Task IAsyncLifetime.InitializeAsync() => factory.ResetAsync();

    Task IAsyncLifetime.DisposeAsync() => Task.CompletedTask;

    private static async Task<Guid> CreateFolderAsync(HttpClient client, string name)
    {
        var response = await client.PostAsJsonAsync("/api/folders", new { name });
        response.EnsureSuccessStatusCode();
        return Guid.Parse((await response.Content.ReadFromJsonAsync<Dictionary<string, object>>())!["id"].ToString()!);
    }

    private static async Task CreateFileAsync(HttpClient client, Guid folderId, string name, string title)
    {
        var response = await client.PostAsJsonAsync($"/api/folders/{folderId}/files", new { name, title });
        response.EnsureSuccessStatusCode();
    }

    [Fact]
    public async Task Finds_a_file_by_its_title_and_returns_the_response_shape()
    {
        var client = await factory.CreateAuthenticatedClientAsync();
        var folder = await CreateFolderAsync(client, "Newsroom");
        await CreateFileAsync(client, folder, "wx.wav", "Weather report");

        var response = await client.GetAsync("/api/search?q=weather");

        response.StatusCode.Should().Be(HttpStatusCode.OK);
        var body = JsonDocument.Parse(await response.Content.ReadAsStringAsync()).RootElement;
        body.GetProperty("hasMore").GetBoolean().Should().BeFalse();
        var results = body.GetProperty("results");
        results.GetArrayLength().Should().Be(1);
        results[0].GetProperty("title").GetString().Should().Be("Weather report");
        results[0].GetProperty("folderPath").GetString().Should().Be("Newsroom");
    }

    [Fact]
    public async Task Rejects_a_query_below_the_three_character_minimum()
    {
        var client = await factory.CreateAuthenticatedClientAsync();

        var response = await client.GetAsync("/api/search?q=ab");

        response.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        var body = await response.Content.ReadFromJsonAsync<Dictionary<string, object>>();
        body!["code"].ToString().Should().Be("catalog.search.query_too_short");
    }

    [Fact]
    public async Task Requires_authentication()
    {
        var client = factory.CreateClient();

        var response = await client.GetAsync("/api/search?q=weather");

        response.StatusCode.Should().Be(HttpStatusCode.Unauthorized);
    }
}

/// <summary>
/// Principle III: with the <c>Search</c> flag off the endpoint is hidden (404) even though the
/// <c>Catalog</c> group is on — the flag filter runs before the handler, so no database is touched.
/// </summary>
public sealed class SearchFlagOffTests : IClassFixture<SearchFlagOffTests.FlagOffFactory>
{
    public sealed class FlagOffFactory : WebApplicationFactory<Program>
    {
        protected override void ConfigureWebHost(IWebHostBuilder builder)
        {
            builder.UseEnvironment("Development");
            builder.ConfigureAppConfiguration((_, cfg) =>
                cfg.AddInMemoryCollection(new Dictionary<string, string?>
                {
                    ["FeatureManagement:Catalog"] = "true",
                    ["FeatureManagement:Search"] = "false",
                    ["ConnectionStrings:Catalog"] = "Host=localhost;Database=unused",
                }));
        }
    }

    private readonly FlagOffFactory _factory;

    public SearchFlagOffTests(FlagOffFactory factory) => _factory = factory;

    [Fact]
    public async Task Search_is_hidden_when_the_flag_is_off()
    {
        var client = _factory.CreateClient();
        var login = await client.PostAsJsonAsync("/api/auth/login", new { username = "admin", password = "admin" });
        login.EnsureSuccessStatusCode();

        var response = await client.GetAsync("/api/search?q=weather");

        response.StatusCode.Should().Be(HttpStatusCode.NotFound);
    }
}
