using System.Net.Http.Json;
using System.Text.Json;
using FluentAssertions;
using Xunit;

namespace AudioMam.Tests.Catalog;

/// <summary>
/// Sprint 13 T027 (feature 021) — near-real-time freshness (FR-011/SC-006): a newly created file is
/// findable, a metadata edit makes it match its new content and stop matching the old, and trashing
/// it drops it from results — all reflected on the next search (the V8 generated columns update in the
/// writing transaction). Written first (Principle VIII).
/// </summary>
[Collection(CatalogDbCollection.Name)]
public sealed class SearchFreshnessTests(CatalogApiFactory factory) : IAsyncLifetime
{
    Task IAsyncLifetime.InitializeAsync() => factory.ResetAsync();

    Task IAsyncLifetime.DisposeAsync() => Task.CompletedTask;

    private static readonly Guid DefaultGroup = Guid.Parse("11111111-1111-1111-1111-111111111111");
    private static readonly Guid Uncategorized = Guid.Parse("22222222-2222-2222-2222-222222222222");

    private static async Task<int> MatchCountAsync(HttpClient client, string q)
    {
        var response = await client.GetAsync($"/api/search?q={Uri.EscapeDataString(q)}");
        response.EnsureSuccessStatusCode();
        return JsonDocument.Parse(await response.Content.ReadAsStringAsync())
            .RootElement.GetProperty("results").GetArrayLength();
    }

    [Fact]
    public async Task Create_edit_and_trash_are_each_reflected_on_the_next_search()
    {
        var client = await factory.CreateAuthenticatedClientAsync();
        var folder = Guid.Parse((await (await client.PostAsJsonAsync("/api/folders", new { name = "Newsroom" }))
            .Content.ReadFromJsonAsync<Dictionary<string, object>>())!["id"].ToString()!);

        // Create → findable on its title.
        var fileId = Guid.Parse((await (await client.PostAsJsonAsync(
            $"/api/folders/{folder}/files", new { name = "item.wav", title = "Alphafresh" }))
            .Content.ReadFromJsonAsync<Dictionary<string, object>>())!["id"].ToString()!);
        (await MatchCountAsync(client, "alphafresh")).Should().Be(1);

        // Edit the title → matches the new content, no longer the old.
        (await client.PatchAsJsonAsync($"/api/files/{fileId}/metadata", new
        {
            title = "Betafresh",
            groupId = DefaultGroup,
            categoryId = Uncategorized,
        })).EnsureSuccessStatusCode();
        (await MatchCountAsync(client, "betafresh")).Should().Be(1);
        (await MatchCountAsync(client, "alphafresh")).Should().Be(0);

        // Trash → drops out of results.
        (await client.DeleteAsync($"/api/files/{fileId}")).EnsureSuccessStatusCode();
        (await MatchCountAsync(client, "betafresh")).Should().Be(0);
    }
}
