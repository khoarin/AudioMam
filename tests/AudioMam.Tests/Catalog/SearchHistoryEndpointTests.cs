using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using FluentAssertions;
using Xunit;

namespace AudioMam.Tests.Catalog;

/// <summary>
/// Sprint 14 T044 (feature 022) — the search-history endpoints against the running API: recording a
/// committed search, coalescing an identical consecutive one (FR-017), the Today bucket, and clearing
/// (FR-016). Gated behind the Search flag. Written first (Principle VIII).
/// </summary>
[Collection(CatalogDbCollection.Name)]
public sealed class SearchHistoryEndpointTests(CatalogApiFactory factory) : IAsyncLifetime
{
    Task IAsyncLifetime.InitializeAsync() => factory.ResetAsync();

    Task IAsyncLifetime.DisposeAsync() => Task.CompletedTask;

    private static JsonElement Today(JsonElement root) => root.GetProperty("today");

    [Fact]
    public async Task A_recorded_search_appears_in_todays_bucket()
    {
        var client = await factory.CreateAuthenticatedClientAsync();

        var recorded = await client.PostAsJsonAsync("/api/search/history", new { version = 1, query = "bão" });
        recorded.StatusCode.Should().Be(HttpStatusCode.NoContent);

        var root = JsonDocument.Parse(
            await (await client.GetAsync("/api/search/history")).Content.ReadAsStringAsync()).RootElement;
        Today(root).GetArrayLength().Should().Be(1);
        Today(root)[0].GetProperty("definition").GetProperty("query").GetString().Should().Be("bão");
    }

    [Fact]
    public async Task An_identical_consecutive_search_does_not_duplicate()
    {
        var client = await factory.CreateAuthenticatedClientAsync();

        await client.PostAsJsonAsync("/api/search/history", new { version = 1, query = "bão" });
        await client.PostAsJsonAsync("/api/search/history", new { version = 1, query = "bão" });

        var root = JsonDocument.Parse(
            await (await client.GetAsync("/api/search/history")).Content.ReadAsStringAsync()).RootElement;
        Today(root).GetArrayLength().Should().Be(1, "an identical consecutive search coalesces");
    }

    [Fact]
    public async Task A_different_search_adds_a_second_entry()
    {
        var client = await factory.CreateAuthenticatedClientAsync();

        await client.PostAsJsonAsync("/api/search/history", new { version = 1, query = "bão" });
        await client.PostAsJsonAsync("/api/search/history", new { version = 1, query = "lũ" });

        var root = JsonDocument.Parse(
            await (await client.GetAsync("/api/search/history")).Content.ReadAsStringAsync()).RootElement;
        Today(root).GetArrayLength().Should().Be(2);
    }

    [Fact]
    public async Task Clearing_history_empties_it()
    {
        var client = await factory.CreateAuthenticatedClientAsync();
        await client.PostAsJsonAsync("/api/search/history", new { version = 1, query = "bão" });

        (await client.DeleteAsync("/api/search/history")).StatusCode.Should().Be(HttpStatusCode.NoContent);

        var root = JsonDocument.Parse(
            await (await client.GetAsync("/api/search/history")).Content.ReadAsStringAsync()).RootElement;
        Today(root).GetArrayLength().Should().Be(0);
    }
}
