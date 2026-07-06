using System.Net;
using System.Net.Http.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.Configuration;
using Xunit;
using FluentAssertions;

namespace AudioMam.Tests.Catalog;

/// <summary>
/// Principle III: with the <c>Catalog</c> flag off, every Sprint 8 endpoint returns the
/// flag-disabled response (404) after authentication — no database is touched (the session opens
/// lazily), so this factory runs without a container.
/// </summary>
public sealed class CatalogFlagOffTests : IClassFixture<CatalogFlagOffTests.FlagOffFactory>
{
    public sealed class FlagOffFactory : WebApplicationFactory<Program>
    {
        protected override void ConfigureWebHost(IWebHostBuilder builder)
        {
            builder.UseEnvironment("Development");
            builder.ConfigureAppConfiguration((_, cfg) =>
                cfg.AddInMemoryCollection(new Dictionary<string, string?>
                {
                    ["FeatureManagement:Catalog"] = "false",
                    ["ConnectionStrings:Catalog"] = "Host=localhost;Database=unused",
                }));
        }
    }

    private readonly FlagOffFactory _factory;

    public CatalogFlagOffTests(FlagOffFactory factory) => _factory = factory;

    [Theory]
    [InlineData("/api/folders")]
    [InlineData("/api/categories")]
    [InlineData("/api/statuses")]
    [InlineData("/api/groups")]
    public async Task Catalog_surface_is_hidden_when_the_flag_is_off(string path)
    {
        var client = _factory.CreateClient();
        var login = await client.PostAsJsonAsync("/api/auth/login", new { username = "admin", password = "admin" });
        login.EnsureSuccessStatusCode();

        var res = await client.GetAsync(path);

        res.StatusCode.Should().Be(HttpStatusCode.NotFound);
    }

    [Fact]
    public async Task File_endpoint_is_hidden_when_the_flag_is_off()
    {
        var client = _factory.CreateClient();
        var login = await client.PostAsJsonAsync("/api/auth/login", new { username = "admin", password = "admin" });
        login.EnsureSuccessStatusCode();

        (await client.GetAsync($"/api/files/{Guid.NewGuid()}")).StatusCode.Should().Be(HttpStatusCode.NotFound);
        (await client.PutAsJsonAsync($"/api/folders/{Guid.NewGuid()}/access", new { grants = Array.Empty<object>() }))
            .StatusCode.Should().Be(HttpStatusCode.NotFound);
    }
}
