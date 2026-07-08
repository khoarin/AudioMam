using System.Net.Http.Json;
using System.Text.Json;
using FluentAssertions;
using Xunit;

namespace AudioMam.Tests.Catalog;

/// <summary>
/// Sprint 13 T023 (feature 021) — the sprint's hard criterion "diacritic keyword → correct file":
/// diacritic- and case-insensitive matching over Vietnamese content, including đ↔d, with the stored
/// diacritics returned intact (SC-002/SC-004). Written first (Principle VIII).
/// </summary>
[Collection(CatalogDbCollection.Name)]
public sealed class SearchVietnameseMatchingTests(CatalogApiFactory factory) : IAsyncLifetime
{
    Task IAsyncLifetime.InitializeAsync() => factory.ResetAsync();

    Task IAsyncLifetime.DisposeAsync() => Task.CompletedTask;

    private async Task<HttpClient> SeedAsync(params (string Name, string Title)[] files)
    {
        var client = await factory.CreateAuthenticatedClientAsync();
        var folder = Guid.Parse((await (await client.PostAsJsonAsync("/api/folders", new { name = "Thời sự" }))
            .Content.ReadFromJsonAsync<Dictionary<string, object>>())!["id"].ToString()!);
        foreach (var (name, title) in files)
            (await client.PostAsJsonAsync($"/api/folders/{folder}/files", new { name, title }))
                .EnsureSuccessStatusCode();
        return client;
    }

    private static async Task<JsonElement> SearchAsync(HttpClient client, string q)
    {
        var response = await client.GetAsync($"/api/search?q={Uri.EscapeDataString(q)}");
        response.EnsureSuccessStatusCode();
        return JsonDocument.Parse(await response.Content.ReadAsStringAsync()).RootElement.GetProperty("results");
    }

    private static IEnumerable<string> Titles(JsonElement results) =>
        results.EnumerateArray().Select(r => r.GetProperty("title").GetString()!);

    [Theory]
    [InlineData("thu am buoi sang")] // no diacritics, lower case
    [InlineData("Thu Âm")]           // with diacritics
    [InlineData("THU AM")]           // upper case, no diacritics
    public async Task Finds_a_diacritic_title_from_folded_and_exact_forms(string query)
    {
        var client = await SeedAsync(("thu-am.wav", "Thu Âm Buổi Sáng"));

        var results = await SearchAsync(client, query);

        Titles(results).Should().Contain("Thu Âm Buổi Sáng", "the stored diacritics come back intact");
    }

    [Fact]
    public async Task Folds_the_Vietnamese_d_with_stroke()
    {
        var client = await SeedAsync(("dai.wav", "Đài Tiếng Nói"));

        Titles(await SearchAsync(client, "dai")).Should().Contain("Đài Tiếng Nói");
        Titles(await SearchAsync(client, "Đài")).Should().Contain("Đài Tiếng Nói");
    }

    [Fact]
    public async Task Does_not_match_an_unrelated_query()
    {
        var client = await SeedAsync(("thu-am.wav", "Thu Âm Buổi Sáng"));

        (await SearchAsync(client, "xyz")).GetArrayLength().Should().Be(0);
    }
}
