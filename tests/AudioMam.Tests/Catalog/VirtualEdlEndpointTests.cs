using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using FluentAssertions;
using Microsoft.AspNetCore.Hosting;
using Microsoft.Extensions.Configuration;
using Xunit;

namespace AudioMam.Tests.Catalog;

/// <summary>
/// Sprint 22 US4 (T047) — the virtual-EDL HTTP contract: POST /api/folders/{id}/files/edl ⇒ 201
/// kind=edl FileDto (media null, browsable, Created history); GET /api/files/{id}/edl returns the
/// envelope VERBATIM (409 on an audio file); PUT re-saves IN PLACE (EdlUpdated history, no second
/// file); DELETE /api/files/{id} of a referenced source ⇒ 409 problem with `referencedBy`, retried
/// with ?confirm=true ⇒ 204; search results carry `kind`. Written first (Principle VIII);
/// Vietnamese names exercised (Principle II).
/// </summary>
[Collection(CatalogDbCollection.Name)]
public sealed class VirtualEdlEndpointTests : IAsyncLifetime
{
    private readonly CatalogApiFactory _factory;

    public VirtualEdlEndpointTests(CatalogApiFactory factory) => _factory = factory;

    Task IAsyncLifetime.InitializeAsync() => _factory.ResetAsync();

    Task IAsyncLifetime.DisposeAsync() => Task.CompletedTask;

    private sealed record FileResponse(Guid Id, Guid FolderId, string Name, string Kind, object? Media);

    private sealed record FolderResponse(Guid Id, string Name);

    private static object Envelope(params Guid[] sourceIds) => new
    {
        version = 7,
        timeline = new { sampleRate = 48_000 },
        tracks = new[]
        {
            new
            {
                id = "track-0",
                index = 0,
                segments = sourceIds.Select((id, i) => new
                {
                    id = $"s{i}",
                    sourceFileId = id.ToString(),
                    sourceInFrames = 0,
                    sourceOutFrames = 48_000,
                    positionFrames = i * 48_000,
                }).ToArray(),
            },
        },
    };

    private async Task<FolderResponse> CreateFolderAsync(HttpClient client, string name)
    {
        var res = await client.PostAsJsonAsync("/api/folders", new { name });
        res.StatusCode.Should().Be(HttpStatusCode.Created);
        return (await res.Content.ReadFromJsonAsync<FolderResponse>())!;
    }

    private async Task<FileResponse> CreateSourceAsync(HttpClient client, Guid folderId, string name)
    {
        var res = await client.PostAsJsonAsync($"/api/folders/{folderId}/files", new { name });
        res.StatusCode.Should().Be(HttpStatusCode.Created);
        return (await res.Content.ReadFromJsonAsync<FileResponse>())!;
    }

    private static Task<HttpResponseMessage> SaveEdlAsync(
        HttpClient client, Guid folderId, string name, object document, params Guid[] referencedFileIds) =>
        client.PostAsJsonAsync($"/api/folders/{folderId}/files/edl",
            new { name, document, referencedFileIds });

    [Fact]
    public async Task Saving_creates_a_browsable_kind_edl_file_with_Created_history()
    {
        var client = await _factory.CreateAuthenticatedClientAsync();
        var folder = await CreateFolderAsync(client, "Dự án");

        var res = await SaveEdlAsync(client, folder.Id, "bản dựng ảo", Envelope());

        res.StatusCode.Should().Be(HttpStatusCode.Created);
        var file = (await res.Content.ReadFromJsonAsync<FileResponse>())!;
        file.Kind.Should().Be("edl");
        file.Media.Should().BeNull();

        // Browsable in the folder listing, kind carried.
        var contents = await client.GetStringAsync($"/api/folders/{folder.Id}/contents");
        contents.Should().Contain("bản dựng ảo").And.Contain("\"edl\"");

        var history = await client.GetStringAsync($"/api/files/{file.Id}/history");
        history.Should().Contain("created");
    }

    [Fact]
    public async Task The_document_reads_back_verbatim_and_an_audio_file_refuses_the_surface()
    {
        var client = await _factory.CreateAuthenticatedClientAsync();
        var folder = await CreateFolderAsync(client, "F");
        var source = await CreateSourceAsync(client, folder.Id, "source");
        var created = (await (await SaveEdlAsync(client, folder.Id, "edl", Envelope(source.Id), source.Id))
            .Content.ReadFromJsonAsync<FileResponse>())!;

        var res = await client.GetAsync($"/api/files/{created.Id}/edl");
        res.StatusCode.Should().Be(HttpStatusCode.OK);
        var payload = JsonDocument.Parse(await res.Content.ReadAsStringAsync());
        payload.RootElement.GetProperty("document").GetProperty("version").GetInt32().Should().Be(7);
        payload.RootElement.GetProperty("document").GetProperty("tracks")[0]
            .GetProperty("segments")[0].GetProperty("sourceFileId").GetString()
            .Should().Be(source.Id.ToString());

        (await client.GetAsync($"/api/files/{source.Id}/edl")).StatusCode.Should().Be(HttpStatusCode.Conflict);
    }

    [Fact]
    public async Task Put_re_saves_the_same_file_in_place_with_EdlUpdated_history()
    {
        var client = await _factory.CreateAuthenticatedClientAsync();
        var folder = await CreateFolderAsync(client, "F");
        var created = (await (await SaveEdlAsync(client, folder.Id, "edl", Envelope()))
            .Content.ReadFromJsonAsync<FileResponse>())!;

        var res = await client.PutAsJsonAsync($"/api/files/{created.Id}/edl",
            new { document = Envelope(), referencedFileIds = Array.Empty<Guid>() });

        res.StatusCode.Should().Be(HttpStatusCode.NoContent);
        var history = await client.GetStringAsync($"/api/files/{created.Id}/history");
        history.Should().Contain("edlUpdated");

        // No second file appeared — the save was in place (Q8).
        var contents = await client.GetStringAsync($"/api/folders/{folder.Id}/contents");
        contents.Split("\"kind\":\"edl\"").Length.Should().Be(2, "exactly one kind=edl file exists");
    }

    [Fact]
    public async Task Trashing_a_referenced_source_warns_409_and_confirm_proceeds()
    {
        var client = await _factory.CreateAuthenticatedClientAsync();
        var folder = await CreateFolderAsync(client, "F");
        var source = await CreateSourceAsync(client, folder.Id, "nguồn âm");
        (await SaveEdlAsync(client, folder.Id, "dự án S22", Envelope(source.Id), source.Id))
            .StatusCode.Should().Be(HttpStatusCode.Created);

        var warned = await client.DeleteAsync($"/api/files/{source.Id}");
        warned.StatusCode.Should().Be(HttpStatusCode.Conflict);
        var problem = await warned.Content.ReadAsStringAsync();
        problem.Should().Contain("referenced_by_edl").And.Contain("dự án S22");

        (await client.DeleteAsync($"/api/files/{source.Id}?confirm=true"))
            .StatusCode.Should().Be(HttpStatusCode.NoContent);
    }

    [Fact]
    public async Task An_unreferenced_file_trashes_exactly_as_before()
    {
        var client = await _factory.CreateAuthenticatedClientAsync();
        var folder = await CreateFolderAsync(client, "F");
        var source = await CreateSourceAsync(client, folder.Id, "plain");

        (await client.DeleteAsync($"/api/files/{source.Id}")).StatusCode.Should().Be(HttpStatusCode.NoContent);
    }

    [Fact]
    public async Task Search_results_carry_the_kind_for_edl_hits()
    {
        var client = await _factory.CreateAuthenticatedClientAsync();
        var folder = await CreateFolderAsync(client, "F");
        (await SaveEdlAsync(client, folder.Id, "searchable-edl", Envelope()))
            .StatusCode.Should().Be(HttpStatusCode.Created);

        var res = await client.GetStringAsync("/api/search?q=searchable-edl");
        res.Should().Contain("searchable-edl").And.Contain("\"edl\"");
    }

    [Fact]
    public async Task The_Editor_flag_off_hides_the_edl_surface()
    {
        await using var flagOff = _factory.WithWebHostBuilder(builder =>
            builder.ConfigureAppConfiguration((_, cfg) =>
                cfg.AddInMemoryCollection(new Dictionary<string, string?> { ["FeatureManagement:Editor"] = "false" })));
        var client = flagOff.CreateClient();
        var login = await client.PostAsJsonAsync("/api/auth/login",
            new { username = CatalogApiFactory.Username, password = CatalogApiFactory.Password });
        login.EnsureSuccessStatusCode();

        (await SaveEdlAsync(client, Guid.NewGuid(), "x", Envelope()))
            .StatusCode.Should().Be(HttpStatusCode.NotFound);
        (await client.GetAsync($"/api/files/{Guid.NewGuid()}/edl")).StatusCode.Should().Be(HttpStatusCode.NotFound);
    }
}
