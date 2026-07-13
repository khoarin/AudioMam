using System.Net;
using System.Net.Http.Json;
using AudioMam.Domain.Catalog.Ports;
using FluentAssertions;
using Microsoft.AspNetCore.Hosting;
using Microsoft.Extensions.Configuration;
using Xunit;

namespace AudioMam.Tests.Catalog;

/// <summary>
/// Sprint 22 US3 (T036) — POST /api/folders/{id}/files/from-edit contract: a client-rendered PCM
/// WAV master becomes a NEW managed catalog file (201, media row, streams back byte-identical);
/// names auto-uniquify; format=bwf routes through the transcoder (the fake's output is not a
/// readable WAV, so the BWF happy path is covered by FfmpegTranscoderTests — here we assert the
/// invocation and the clean refusal); transcode failure ⇒ 422; unknown folder ⇒ 404; the Editor
/// flag off hides the surface. Written first (Principle VIII); uses the standard PCM sample
/// (Principle II).
/// </summary>
[Collection(CatalogDbCollection.Name)]
public sealed class SaveRenderedEditEndpointTests : IAsyncLifetime
{
    private readonly CatalogApiFactory _factory;

    public SaveRenderedEditEndpointTests(CatalogApiFactory factory) => _factory = factory;

    Task IAsyncLifetime.InitializeAsync()
    {
        _factory.Transcoder.FailNext = false;
        return _factory.ResetAsync();
    }

    Task IAsyncLifetime.DisposeAsync() => Task.CompletedTask;

    private sealed record MediaResponse(string Format, long DurationMs, int SampleRateHz, int Channels, long SizeBytes);

    private sealed record FileResponse(Guid Id, Guid FolderId, string Name, MediaResponse? Media);

    private sealed record FolderResponse(Guid Id, string Name);

    private static string SamplePath(string name) =>
        Path.Combine(AppContext.BaseDirectory, "TestData", "samples", name);

    private static MultipartFormDataContent FromEditBody(byte[] master, string name, string format)
    {
        var content = new MultipartFormDataContent();
        content.Add(new StringContent(name), "name");
        content.Add(new StringContent(format), "format");
        content.Add(new ByteArrayContent(master), "master", "master.wav");
        return content;
    }

    private async Task<FolderResponse> CreateFolderAsync(HttpClient client, string name)
    {
        var res = await client.PostAsJsonAsync("/api/folders", new { name });
        res.StatusCode.Should().Be(HttpStatusCode.Created);
        return (await res.Content.ReadFromJsonAsync<FolderResponse>())!;
    }

    [Fact]
    public async Task Saving_a_pcm_master_creates_a_managed_catalog_file_byte_identical()
    {
        var client = await _factory.CreateAuthenticatedClientAsync();
        var folder = await CreateFolderAsync(client, "Bản dựng");
        var master = await File.ReadAllBytesAsync(SamplePath("sample-pcm.wav"));

        var res = await client.PostAsync($"/api/folders/{folder.Id}/files/from-edit",
            FromEditBody(master, "render tiếng Việt", "pcm_wav"));

        res.StatusCode.Should().Be(HttpStatusCode.Created);
        var file = (await res.Content.ReadFromJsonAsync<FileResponse>())!;
        file.FolderId.Should().Be(folder.Id);
        file.Name.Should().Be("render tiếng Việt");
        file.Media!.Format.Should().Be("pcm_wav");
        file.Media.SizeBytes.Should().Be(master.LongLength);

        // The stored blob is the master AS-IS (no transcode on the PCM path).
        var media = await client.GetAsync($"/api/files/{file.Id}/media");
        (await media.Content.ReadAsByteArrayAsync()).Should().Equal(master);

        // A standard Created history event exists (clarification Q7).
        var history = await client.GetAsync($"/api/files/{file.Id}/history");
        (await history.Content.ReadAsStringAsync()).Should().Contain("created");
    }

    [Fact]
    public async Task A_colliding_name_is_auto_uniquified()
    {
        var client = await _factory.CreateAuthenticatedClientAsync();
        var folder = await CreateFolderAsync(client, "Thư mục");
        var master = await File.ReadAllBytesAsync(SamplePath("sample-pcm.wav"));

        (await client.PostAsync($"/api/folders/{folder.Id}/files/from-edit", FromEditBody(master, "render", "pcm_wav")))
            .StatusCode.Should().Be(HttpStatusCode.Created);
        var second = await client.PostAsync($"/api/folders/{folder.Id}/files/from-edit", FromEditBody(master, "render", "pcm_wav"));

        second.StatusCode.Should().Be(HttpStatusCode.Created);
        (await second.Content.ReadFromJsonAsync<FileResponse>())!.Name.Should().Be("render (2)");
    }

    [Fact]
    public async Task Bwf_routes_through_the_transcoder()
    {
        var client = await _factory.CreateAuthenticatedClientAsync();
        var folder = await CreateFolderAsync(client, "BWF");
        var master = await File.ReadAllBytesAsync(SamplePath("sample-pcm.wav"));

        var res = await client.PostAsync($"/api/folders/{folder.Id}/files/from-edit",
            FromEditBody(master, "render-bwf", "bwf"));

        _factory.Transcoder.LastTarget.Should().Be(TranscodeFormat.BroadcastWav);
        // The FAKE transcoder's output is not a readable WAV, so this surfaces as the clean
        // unsupported-format refusal (the real FFmpeg rendition is covered by FfmpegTranscoderTests).
        res.StatusCode.Should().Be(HttpStatusCode.BadRequest);
    }

    [Fact]
    public async Task A_transcode_failure_maps_to_422()
    {
        var client = await _factory.CreateAuthenticatedClientAsync();
        var folder = await CreateFolderAsync(client, "Hỏng");
        _factory.Transcoder.FailNext = true;

        var res = await client.PostAsync($"/api/folders/{folder.Id}/files/from-edit",
            FromEditBody(await File.ReadAllBytesAsync(SamplePath("sample-pcm.wav")), "x", "bwf"));

        res.StatusCode.Should().Be(HttpStatusCode.UnprocessableEntity);
    }

    [Fact]
    public async Task An_unknown_folder_reads_as_not_found()
    {
        var client = await _factory.CreateAuthenticatedClientAsync();
        var res = await client.PostAsync($"/api/folders/{Guid.NewGuid()}/files/from-edit",
            FromEditBody([1], "x", "pcm_wav"));
        res.StatusCode.Should().Be(HttpStatusCode.NotFound);
    }

    [Fact]
    public async Task The_Editor_flag_off_hides_the_surface()
    {
        await using var flagOff = _factory.WithWebHostBuilder(builder =>
            builder.ConfigureAppConfiguration((_, cfg) =>
                cfg.AddInMemoryCollection(new Dictionary<string, string?> { ["FeatureManagement:Editor"] = "false" })));
        var client = flagOff.CreateClient();
        var login = await client.PostAsJsonAsync("/api/auth/login",
            new { username = CatalogApiFactory.Username, password = CatalogApiFactory.Password });
        login.EnsureSuccessStatusCode();

        var res = await client.PostAsync($"/api/folders/{Guid.NewGuid()}/files/from-edit",
            FromEditBody([1], "x", "pcm_wav"));
        res.StatusCode.Should().Be(HttpStatusCode.NotFound);
    }
}
