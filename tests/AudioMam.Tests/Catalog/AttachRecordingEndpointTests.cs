using System.Net;
using System.Net.Http.Json;
using FluentAssertions;
using Microsoft.AspNetCore.Hosting;
using Microsoft.Extensions.Configuration;
using Xunit;

namespace AudioMam.Tests.Catalog;

/// <summary>
/// Sprint 19 (feature 027) T013 — POST /api/files/{id}/media contract (attach recorded media to a
/// reserved empty file): 200 with the now media-bearing file; a non-empty target is rejected (409);
/// unknown file 404; unsupported content 400; oversized 413; the Media flag off hides the surface.
/// Written first (Principle VIII); exercises the standard PCM sample (Principle II).
/// </summary>
[Collection(CatalogDbCollection.Name)]
public sealed class AttachRecordingEndpointTests : IAsyncLifetime
{
    private readonly CatalogApiFactory _factory;

    public AttachRecordingEndpointTests(CatalogApiFactory factory) => _factory = factory;

    Task IAsyncLifetime.InitializeAsync() => _factory.ResetAsync();

    Task IAsyncLifetime.DisposeAsync() => Task.CompletedTask;

    private sealed record MediaResponse(
        string Format, long DurationMs, int SampleRateHz, int Channels,
        int? BitDepth, int? BitRateKbps, long SizeBytes, string SourceFileName);

    private sealed record FileResponse(Guid Id, Guid FolderId, string Name, string? Title, MediaResponse? Media);

    private sealed record FolderResponse(Guid Id, string Name);

    private static string SamplePath(string name) =>
        Path.Combine(AppContext.BaseDirectory, "TestData", "samples", name);

    private static MultipartFormDataContent Multipart(byte[] bytes, string fileName)
    {
        var content = new MultipartFormDataContent();
        content.Add(new ByteArrayContent(bytes), "file", fileName);
        return content;
    }

    private static Task<HttpResponseMessage> AttachAsync(HttpClient client, Guid fileId, byte[] bytes, string name) =>
        client.PostAsync($"/api/files/{fileId}/media", Multipart(bytes, name));

    private static Task<HttpResponseMessage> AttachSampleAsync(HttpClient client, Guid fileId, string sample = "sample-pcm.wav") =>
        AttachAsync(client, fileId, File.ReadAllBytes(SamplePath(sample)), sample);

    private async Task<FolderResponse> CreateFolderAsync(HttpClient client, string name)
    {
        var res = await client.PostAsJsonAsync("/api/folders", new { name });
        res.StatusCode.Should().Be(HttpStatusCode.Created);
        return (await res.Content.ReadFromJsonAsync<FolderResponse>())!;
    }

    private async Task<FileResponse> CreateEmptyFileAsync(HttpClient client, Guid folderId, string name)
    {
        var res = await client.PostAsJsonAsync($"/api/folders/{folderId}/files", new { name });
        res.StatusCode.Should().Be(HttpStatusCode.Created);
        var file = (await res.Content.ReadFromJsonAsync<FileResponse>())!;
        file.Media.Should().BeNull("a reserved named empty file has no media yet");
        return file;
    }

    private static async Task<string?> CodeOf(HttpResponseMessage res)
    {
        var problem = await res.Content.ReadFromJsonAsync<Dictionary<string, object>>();
        return problem is not null && problem.TryGetValue("code", out var code) ? code.ToString() : null;
    }

    [Fact]
    public async Task Recording_into_a_reserved_empty_file_attaches_the_media()
    {
        var client = await _factory.CreateAuthenticatedClientAsync();
        var folder = await CreateFolderAsync(client, "Recordings");
        var empty = await CreateEmptyFileAsync(client, folder.Id, "voiceover-take");

        var res = await AttachSampleAsync(client, empty.Id);

        res.StatusCode.Should().Be(HttpStatusCode.OK);
        var file = (await res.Content.ReadFromJsonAsync<FileResponse>())!;
        file.Id.Should().Be(empty.Id, "the reserved entry keeps its identity");
        file.Name.Should().Be("voiceover-take", "and its name");
        file.Media.Should().NotBeNull();
        file.Media!.Format.Should().Be("pcm_wav");
        file.Media.SampleRateHz.Should().Be(48_000);
        file.Media.SourceFileName.Should().Be("sample-pcm.wav");
    }

    [Fact]
    public async Task Recording_into_a_file_that_already_has_media_is_rejected()
    {
        var client = await _factory.CreateAuthenticatedClientAsync();
        var folder = await CreateFolderAsync(client, "Occupied");
        var empty = await CreateEmptyFileAsync(client, folder.Id, "take");
        (await AttachSampleAsync(client, empty.Id)).StatusCode.Should().Be(HttpStatusCode.OK);

        var second = await AttachSampleAsync(client, empty.Id);

        second.StatusCode.Should().Be(HttpStatusCode.Conflict);
        (await CodeOf(second)).Should().Be("catalog.media.already_has_media");
    }

    [Fact]
    public async Task Unsupported_content_is_rejected()
    {
        var client = await _factory.CreateAuthenticatedClientAsync();
        var folder = await CreateFolderAsync(client, "Rejects");
        var empty = await CreateEmptyFileAsync(client, folder.Id, "take");

        var res = await AttachSampleAsync(client, empty.Id, "sample-fake.wav");

        res.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        (await CodeOf(res)).Should().Be("catalog.media.unsupported_format");
    }

    [Fact]
    public async Task Unknown_file_returns_not_found()
    {
        var client = await _factory.CreateAuthenticatedClientAsync();

        var res = await AttachSampleAsync(client, Guid.NewGuid());

        res.StatusCode.Should().Be(HttpStatusCode.NotFound);
    }

    [Fact]
    public async Task Oversized_uploads_return_413()
    {
        using var limited = _factory.WithWebHostBuilder(b =>
            b.ConfigureAppConfiguration((_, cfg) => cfg.AddInMemoryCollection(
                new Dictionary<string, string?> { ["Media:MaxUploadBytes"] = "1000" })));
        var client = limited.CreateClient();
        var login = await client.PostAsJsonAsync("/api/auth/login",
            new { username = CatalogApiFactory.Username, password = CatalogApiFactory.Password });
        login.EnsureSuccessStatusCode();
        var folder = await CreateFolderAsync(client, "Too big");
        var empty = await CreateEmptyFileAsync(client, folder.Id, "take");

        var res = await AttachAsync(client, empty.Id, new byte[5_000], "big.wav");

        (await CodeOf(res)).Should().Be("catalog.media.too_large");
        res.StatusCode.Should().Be(HttpStatusCode.RequestEntityTooLarge);
    }

    [Fact]
    public async Task Media_flag_off_hides_the_recording_surface()
    {
        // Reserve the empty file with the flag ON, then confirm the attach surface is hidden with it OFF.
        var client = await _factory.CreateAuthenticatedClientAsync();
        var folder = await CreateFolderAsync(client, "Flag off");
        var empty = await CreateEmptyFileAsync(client, folder.Id, "take");

        using var flagged = _factory.WithWebHostBuilder(b =>
            b.ConfigureAppConfiguration((_, cfg) => cfg.AddInMemoryCollection(
                new Dictionary<string, string?> { ["FeatureManagement:Media"] = "false" })));
        var offClient = flagged.CreateClient();
        var login = await offClient.PostAsJsonAsync("/api/auth/login",
            new { username = CatalogApiFactory.Username, password = CatalogApiFactory.Password });
        login.EnsureSuccessStatusCode();

        var res = await AttachSampleAsync(offClient, empty.Id);

        res.StatusCode.Should().Be(HttpStatusCode.NotFound, "Principle III — hidden while the Media flag is off");
    }
}
