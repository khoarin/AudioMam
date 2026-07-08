using System.Net;
using System.Net.Http.Json;
using FluentAssertions;
using Microsoft.AspNetCore.Hosting;
using Microsoft.Extensions.Configuration;
using Xunit;

namespace AudioMam.Tests.Catalog;

/// <summary>
/// Sprint 12 T010/T018 — the delivery endpoints contract (feature 019 US1 + US2) over
/// Testcontainers PostgreSQL, with the deterministic fake transcoder / export store (no ffmpeg,
/// no real drop-folder). Covers download (200 + attachment), export (200 + ExportResult + an
/// `exported` history entry + unchanged status), the error matrix (no_media, transcode_failed,
/// sink_unavailable, not-found), and the Delivery flag gate. Written first (Principle VIII).
/// </summary>
[Collection(CatalogDbCollection.Name)]
public sealed class DeliveryEndpointTests : IAsyncLifetime
{
    private readonly CatalogApiFactory _factory;

    public DeliveryEndpointTests(CatalogApiFactory factory) => _factory = factory;

    Task IAsyncLifetime.InitializeAsync()
    {
        _factory.Transcoder.FailNext = false;
        _factory.ExportStore.FailAvailability = false;
        _factory.ExportStore.Written.Clear();
        return _factory.ResetAsync();
    }

    Task IAsyncLifetime.DisposeAsync() => Task.CompletedTask;

    private sealed record FolderResponse(Guid Id, string Name);
    private sealed record FileResponse(Guid Id, Guid FolderId, string Name, Guid StatusId);
    private sealed record ExportResponse(string ExportedAs, string Format);
    private sealed record HistoryEntry(Guid Id, string Kind);

    private static string SamplePath(string name) =>
        Path.Combine(AppContext.BaseDirectory, "TestData", "samples", name);

    private async Task<FolderResponse> CreateFolderAsync(HttpClient client, string name)
    {
        var res = await client.PostAsJsonAsync("/api/folders", new { name });
        res.StatusCode.Should().Be(HttpStatusCode.Created);
        return (await res.Content.ReadFromJsonAsync<FolderResponse>())!;
    }

    private async Task<FileResponse> ImportSampleAsync(HttpClient client, Guid folderId)
    {
        var content = new MultipartFormDataContent
        {
            { new ByteArrayContent(await File.ReadAllBytesAsync(SamplePath("sample-bwf.wav"))), "file", "sample-bwf.wav" },
        };
        var res = await client.PostAsync($"/api/folders/{folderId}/files/import", content);
        res.StatusCode.Should().Be(HttpStatusCode.Created);
        return (await res.Content.ReadFromJsonAsync<FileResponse>())!;
    }

    private static async Task<string?> CodeOf(HttpResponseMessage res)
    {
        var problem = await res.Content.ReadFromJsonAsync<Dictionary<string, object>>();
        return problem is not null && problem.TryGetValue("code", out var code) ? code.ToString() : null;
    }

    [Fact]
    public async Task Download_returns_the_original_format_attachment()
    {
        var client = await _factory.CreateAuthenticatedClientAsync();
        var folder = await CreateFolderAsync(client, "Delivery");
        var file = await ImportSampleAsync(client, folder.Id);

        var res = await client.GetAsync($"/api/files/{file.Id}/download");

        res.StatusCode.Should().Be(HttpStatusCode.OK);
        // The BWF sample is served unaltered as a WAV container — no transcode.
        res.Content.Headers.ContentType!.MediaType.Should().Be("audio/wav");
        res.Content.Headers.ContentDisposition!.DispositionType.Should().Be("attachment");
    }

    [Fact]
    public async Task Export_of_a_transcode_failure_is_422()
    {
        var client = await _factory.CreateAuthenticatedClientAsync();
        var folder = await CreateFolderAsync(client, "Delivery");
        var file = await ImportSampleAsync(client, folder.Id);
        _factory.Transcoder.FailNext = true;

        var res = await client.PostAsync($"/api/files/{file.Id}/export", content: null);

        res.StatusCode.Should().Be(HttpStatusCode.UnprocessableEntity);
        (await CodeOf(res)).Should().Be("catalog.media.transcode_failed");
    }

    [Fact]
    public async Task Download_of_an_empty_entry_is_404_no_media()
    {
        var client = await _factory.CreateAuthenticatedClientAsync();
        var folder = await CreateFolderAsync(client, "Delivery");
        var create = await client.PostAsJsonAsync($"/api/folders/{folder.Id}/files", new { name = "empty" });
        var empty = (await create.Content.ReadFromJsonAsync<FileResponse>())!;

        var res = await client.GetAsync($"/api/files/{empty.Id}/download");

        res.StatusCode.Should().Be(HttpStatusCode.NotFound);
        (await CodeOf(res)).Should().Be("catalog.media.no_media");
    }

    [Fact]
    public async Task Export_writes_the_pair_records_history_and_leaves_status_unchanged()
    {
        var client = await _factory.CreateAuthenticatedClientAsync();
        var folder = await CreateFolderAsync(client, "Delivery");
        var file = await ImportSampleAsync(client, folder.Id);

        var res = await client.PostAsync($"/api/files/{file.Id}/export", content: null);

        res.StatusCode.Should().Be(HttpStatusCode.OK);
        var result = (await res.Content.ReadFromJsonAsync<ExportResponse>())!;
        result.Format.Should().Be("bwf");
        result.ExportedAs.Should().NotBeNullOrWhiteSpace();

        _factory.ExportStore.Written.Should().ContainSingle()
            .Which.Xml.Should().Contain("<DaletFile>");

        var history = await client.GetFromJsonAsync<List<HistoryEntry>>($"/api/files/{file.Id}/history");
        history!.Should().Contain(entry => entry.Kind == "exported");

        var after = await client.GetFromJsonAsync<FileResponse>($"/api/files/{file.Id}");
        after!.StatusId.Should().Be(file.StatusId); // FR-014 — export never changes status
    }

    [Fact]
    public async Task Export_with_an_unavailable_sink_is_503_and_records_nothing()
    {
        var client = await _factory.CreateAuthenticatedClientAsync();
        var folder = await CreateFolderAsync(client, "Delivery");
        var file = await ImportSampleAsync(client, folder.Id);
        _factory.ExportStore.FailAvailability = true;

        var res = await client.PostAsync($"/api/files/{file.Id}/export", content: null);

        res.StatusCode.Should().Be(HttpStatusCode.ServiceUnavailable);
        (await CodeOf(res)).Should().Be("catalog.export.sink_unavailable");

        var history = await client.GetFromJsonAsync<List<HistoryEntry>>($"/api/files/{file.Id}/history");
        history!.Should().NotContain(entry => entry.Kind == "exported");
    }

    [Fact]
    public async Task Delivery_endpoints_are_404_when_the_flag_is_off()
    {
        using var flagged = _factory.WithWebHostBuilder(b =>
            b.ConfigureAppConfiguration((_, cfg) => cfg.AddInMemoryCollection(
                new Dictionary<string, string?> { ["FeatureManagement:Delivery"] = "false" })));
        var client = flagged.CreateClient();
        var login = await client.PostAsJsonAsync("/api/auth/login",
            new { username = CatalogApiFactory.Username, password = CatalogApiFactory.Password });
        login.EnsureSuccessStatusCode();

        var download = await client.GetAsync($"/api/files/{Guid.NewGuid()}/download");
        var export = await client.PostAsync($"/api/files/{Guid.NewGuid()}/export", content: null);

        download.StatusCode.Should().Be(HttpStatusCode.NotFound);
        export.StatusCode.Should().Be(HttpStatusCode.NotFound);
    }

    [Fact]
    public async Task Download_of_a_missing_file_is_404()
    {
        var client = await _factory.CreateAuthenticatedClientAsync();
        var res = await client.GetAsync($"/api/files/{Guid.NewGuid()}/download");
        res.StatusCode.Should().Be(HttpStatusCode.NotFound);
    }
}
