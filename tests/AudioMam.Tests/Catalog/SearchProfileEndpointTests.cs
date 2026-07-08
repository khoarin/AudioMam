using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using FluentAssertions;
using Xunit;

namespace AudioMam.Tests.Catalog;

/// <summary>
/// Sprint 14 T035 (feature 022) — the saved-profile endpoints against the running API: create → list →
/// get, the upsert-on-name rule (FR-013), rename, delete, and validation. Gated behind the Search flag.
/// Written first (Principle VIII).
/// </summary>
[Collection(CatalogDbCollection.Name)]
public sealed class SearchProfileEndpointTests(CatalogApiFactory factory) : IAsyncLifetime
{
    Task IAsyncLifetime.InitializeAsync() => factory.ResetAsync();

    Task IAsyncLifetime.DisposeAsync() => Task.CompletedTask;

    private static object Body(string name, object definition) => new { name, definition };

    [Fact]
    public async Task Create_then_list_and_get_round_trips_the_definition()
    {
        var client = await factory.CreateAuthenticatedClientAsync();

        var created = await client.PostAsJsonAsync("/api/search/profiles",
            Body("Thời sự tuần này", new { version = 1, query = "bão AND lũ" }));
        created.EnsureSuccessStatusCode();
        var id = JsonDocument.Parse(await created.Content.ReadAsStringAsync())
            .RootElement.GetProperty("id").GetString();

        var list = JsonDocument.Parse(
            await (await client.GetAsync("/api/search/profiles")).Content.ReadAsStringAsync()).RootElement;
        list.EnumerateArray().Select(p => p.GetProperty("name").GetString()).Should().Contain("Thời sự tuần này");

        var one = JsonDocument.Parse(
            await (await client.GetAsync($"/api/search/profiles/{id}")).Content.ReadAsStringAsync()).RootElement;
        one.GetProperty("definition").GetProperty("query").GetString().Should().Be("bão AND lũ");
    }

    [Fact]
    public async Task Saving_under_an_existing_name_upserts_rather_than_duplicating()
    {
        var client = await factory.CreateAuthenticatedClientAsync();

        await client.PostAsJsonAsync("/api/search/profiles", Body("My search", new { version = 1, query = "a" }));
        await client.PostAsJsonAsync("/api/search/profiles", Body("My search", new { version = 1, query = "b" }));

        var list = JsonDocument.Parse(
            await (await client.GetAsync("/api/search/profiles")).Content.ReadAsStringAsync()).RootElement;
        list.GetArrayLength().Should().Be(1, "re-saving the same name updates in place");
        list[0].GetProperty("definition").GetProperty("query").GetString().Should().Be("b");
    }

    [Fact]
    public async Task Rename_and_delete_work()
    {
        var client = await factory.CreateAuthenticatedClientAsync();
        var created = await client.PostAsJsonAsync("/api/search/profiles", Body("Old", new { version = 1, query = "a" }));
        var id = JsonDocument.Parse(await created.Content.ReadAsStringAsync()).RootElement.GetProperty("id").GetString();

        var renamed = await client.PutAsJsonAsync($"/api/search/profiles/{id}", new { name = "New" });
        renamed.EnsureSuccessStatusCode();
        JsonDocument.Parse(await renamed.Content.ReadAsStringAsync()).RootElement.GetProperty("name").GetString()
            .Should().Be("New");

        (await client.DeleteAsync($"/api/search/profiles/{id}")).StatusCode.Should().Be(HttpStatusCode.NoContent);
        (await client.GetAsync($"/api/search/profiles/{id}")).StatusCode.Should().Be(HttpStatusCode.NotFound);
    }

    [Fact]
    public async Task A_blank_name_is_rejected()
    {
        var client = await factory.CreateAuthenticatedClientAsync();

        var response = await client.PostAsJsonAsync("/api/search/profiles",
            Body("   ", new { version = 1, query = "a" }));

        response.StatusCode.Should().Be(HttpStatusCode.BadRequest);
    }
}
