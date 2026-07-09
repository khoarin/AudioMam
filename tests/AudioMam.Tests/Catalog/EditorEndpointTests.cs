using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using FluentAssertions;
using Xunit;

namespace AudioMam.Tests.Catalog;

/// <summary>
/// Sprint 15 T034 (feature 023) — the saved-edit endpoints against the running API: save → list → get,
/// the upsert-on-name rule (FR-012), rename, delete, and validation. The EDL document round-trips
/// verbatim. Gated behind the Editor flag. Written first (Principle VIII).
/// </summary>
[Collection(CatalogDbCollection.Name)]
public sealed class EditorEndpointTests(CatalogApiFactory factory) : IAsyncLifetime
{
    Task IAsyncLifetime.InitializeAsync() => factory.ResetAsync();

    Task IAsyncLifetime.DisposeAsync() => Task.CompletedTask;

    private static object Envelope(int sampleRate) => new
    {
        version = 1,
        timeline = new { sampleRate },
        tracks = new[] { new { id = "track-0", index = 0, segments = Array.Empty<object>() } },
    };

    private static object Body(string name, object document) => new { name, document };

    [Fact]
    public async Task Save_then_list_and_get_round_trips_the_document()
    {
        var client = await factory.CreateAuthenticatedClientAsync();

        var created = await client.PostAsJsonAsync("/api/editor/edits",
            Body("Bản dựng tối", Envelope(48_000)));
        created.EnsureSuccessStatusCode();
        var id = JsonDocument.Parse(await created.Content.ReadAsStringAsync())
            .RootElement.GetProperty("id").GetString();

        var list = JsonDocument.Parse(
            await (await client.GetAsync("/api/editor/edits")).Content.ReadAsStringAsync()).RootElement;
        list.EnumerateArray().Select(e => e.GetProperty("name").GetString()).Should().Contain("Bản dựng tối");

        var one = JsonDocument.Parse(
            await (await client.GetAsync($"/api/editor/edits/{id}")).Content.ReadAsStringAsync()).RootElement;
        one.GetProperty("document").GetProperty("timeline").GetProperty("sampleRate").GetInt32()
            .Should().Be(48_000);
    }

    [Fact]
    public async Task Saving_under_an_existing_name_upserts_rather_than_duplicating()
    {
        var client = await factory.CreateAuthenticatedClientAsync();

        await client.PostAsJsonAsync("/api/editor/edits", Body("My edit", Envelope(48_000)));
        await client.PostAsJsonAsync("/api/editor/edits", Body("My edit", Envelope(44_100)));

        var list = JsonDocument.Parse(
            await (await client.GetAsync("/api/editor/edits")).Content.ReadAsStringAsync()).RootElement;
        list.GetArrayLength().Should().Be(1, "re-saving the same name updates in place (FR-012)");

        var id = list[0].GetProperty("id").GetString();
        var one = JsonDocument.Parse(
            await (await client.GetAsync($"/api/editor/edits/{id}")).Content.ReadAsStringAsync()).RootElement;
        one.GetProperty("document").GetProperty("timeline").GetProperty("sampleRate").GetInt32()
            .Should().Be(44_100);
    }

    [Fact]
    public async Task Rename_and_delete_work()
    {
        var client = await factory.CreateAuthenticatedClientAsync();
        var created = await client.PostAsJsonAsync("/api/editor/edits", Body("Old", Envelope(48_000)));
        var id = JsonDocument.Parse(await created.Content.ReadAsStringAsync()).RootElement.GetProperty("id").GetString();

        var renamed = await client.PutAsJsonAsync($"/api/editor/edits/{id}", new { name = "New" });
        renamed.EnsureSuccessStatusCode();
        JsonDocument.Parse(await renamed.Content.ReadAsStringAsync()).RootElement.GetProperty("name").GetString()
            .Should().Be("New");

        (await client.DeleteAsync($"/api/editor/edits/{id}")).StatusCode.Should().Be(HttpStatusCode.NoContent);
        (await client.GetAsync($"/api/editor/edits/{id}")).StatusCode.Should().Be(HttpStatusCode.NotFound);
    }

    [Fact]
    public async Task A_blank_name_is_rejected()
    {
        var client = await factory.CreateAuthenticatedClientAsync();

        var response = await client.PostAsJsonAsync("/api/editor/edits", Body("   ", Envelope(48_000)));

        response.StatusCode.Should().Be(HttpStatusCode.BadRequest);
    }

    [Fact]
    public async Task Getting_an_unknown_edit_is_not_found()
    {
        var client = await factory.CreateAuthenticatedClientAsync();

        var response = await client.GetAsync($"/api/editor/edits/{Guid.NewGuid()}");

        response.StatusCode.Should().Be(HttpStatusCode.NotFound);
    }
}
