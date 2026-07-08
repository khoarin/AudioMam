using System.Net;
using System.Net.Http.Json;
using AudioMam.Infrastructure.Persistence;
using FluentAssertions;
using Microsoft.AspNetCore.Hosting;
using Microsoft.Extensions.Configuration;
using Npgsql;
using Xunit;

namespace AudioMam.Tests.Catalog;

/// <summary>
/// Sprint 9 T040 (US3) — GET /api/files/{id}/media contract: the stored ORIGINAL bytes stream
/// back (200 full / 206 Range / 416 invalid range), correct Content-Type per format, empty
/// entries yield catalog.media.no_media, read-denied and soft-deleted entries answer with the
/// not-found shape (no content leak — spec edge case), Media flag off hides the surface.
/// Written first (Principle VIII); uses the standard samples (Principle II).
/// </summary>
[Collection(CatalogDbCollection.Name)]
public sealed class MediaStreamingTests : IAsyncLifetime
{
    private readonly CatalogApiFactory _factory;

    public MediaStreamingTests(CatalogApiFactory factory) => _factory = factory;

    Task IAsyncLifetime.InitializeAsync() => _factory.ResetAsync();

    Task IAsyncLifetime.DisposeAsync() => Task.CompletedTask;

    private sealed record FolderResponse(Guid Id, string Name);
    private sealed record FileResponse(Guid Id, string Name);

    private static string SamplePath(string name) =>
        Path.Combine(AppContext.BaseDirectory, "TestData", "samples", name);

    private async Task<(HttpClient Client, Guid FolderId, Guid FileId)> ImportSampleAsync(string sample)
    {
        var client = await _factory.CreateAuthenticatedClientAsync();
        var folderRes = await client.PostAsJsonAsync("/api/folders", new { name = $"Stream {sample}" });
        var folder = (await folderRes.Content.ReadFromJsonAsync<FolderResponse>())!;

        var content = new MultipartFormDataContent
        {
            { new ByteArrayContent(await File.ReadAllBytesAsync(SamplePath(sample))), "file", sample },
        };
        var import = await client.PostAsync($"/api/folders/{folder.Id}/files/import", content);
        import.StatusCode.Should().Be(HttpStatusCode.Created);
        var file = (await import.Content.ReadFromJsonAsync<FileResponse>())!;
        return (client, folder.Id, file.Id);
    }

    private static async Task<string?> CodeOf(HttpResponseMessage res)
    {
        var problem = await res.Content.ReadFromJsonAsync<Dictionary<string, object>>();
        return problem is not null && problem.TryGetValue("code", out var code) ? code.ToString() : null;
    }

    [Fact]
    public async Task Full_stream_returns_the_original_bytes_with_wav_content_type()
    {
        var (client, _, fileId) = await ImportSampleAsync("sample-bwf.wav");

        var res = await client.GetAsync($"/api/files/{fileId}/media");

        res.StatusCode.Should().Be(HttpStatusCode.OK);
        res.Content.Headers.ContentType!.MediaType.Should().Be("audio/wav");
        res.Headers.AcceptRanges.Should().Contain("bytes");
        var body = await res.Content.ReadAsByteArrayAsync();
        body.Should().Equal(await File.ReadAllBytesAsync(SamplePath("sample-bwf.wav")),
            "preview plays the stored original, unaltered (clarification / FR-010)");
    }

    [Fact]
    public async Task Mp2_streams_with_mpeg_content_type()
    {
        var (client, _, fileId) = await ImportSampleAsync("sample-mp2.mp2");

        var res = await client.GetAsync($"/api/files/{fileId}/media");

        res.StatusCode.Should().Be(HttpStatusCode.OK);
        res.Content.Headers.ContentType!.MediaType.Should().Be("audio/mpeg");
    }

    [Fact]
    public async Task Valid_range_returns_206_partial_content()
    {
        var (client, _, fileId) = await ImportSampleAsync("sample-pcm.wav");
        using var req = new HttpRequestMessage(HttpMethod.Get, $"/api/files/{fileId}/media");
        req.Headers.Range = new System.Net.Http.Headers.RangeHeaderValue(0, 1023);

        var res = await client.SendAsync(req);

        res.StatusCode.Should().Be(HttpStatusCode.PartialContent);
        res.Content.Headers.ContentRange!.ToString().Should().StartWith("bytes 0-1023/");
        (await res.Content.ReadAsByteArrayAsync()).Length.Should().Be(1024);
    }

    [Fact]
    public async Task Unsatisfiable_range_returns_416()
    {
        var (client, _, fileId) = await ImportSampleAsync("sample-pcm.wav");
        using var req = new HttpRequestMessage(HttpMethod.Get, $"/api/files/{fileId}/media");
        req.Headers.Range = new System.Net.Http.Headers.RangeHeaderValue(999_999_999, null);

        var res = await client.SendAsync(req);

        res.StatusCode.Should().Be(HttpStatusCode.RequestedRangeNotSatisfiable);
    }

    [Fact]
    public async Task Empty_entry_reports_no_media()
    {
        var client = await _factory.CreateAuthenticatedClientAsync();
        var folder = (await (await client.PostAsJsonAsync("/api/folders", new { name = "Empty" }))
            .Content.ReadFromJsonAsync<FolderResponse>())!;
        var file = (await (await client.PostAsJsonAsync($"/api/folders/{folder.Id}/files", new { name = "Ghi âm sáng thứ hai" }))
            .Content.ReadFromJsonAsync<FileResponse>())!;

        var res = await client.GetAsync($"/api/files/{file.Id}/media");

        res.StatusCode.Should().Be(HttpStatusCode.NotFound);
        (await CodeOf(res)).Should().Be("catalog.media.no_media");
    }

    [Fact]
    public async Task Read_denied_answers_with_the_not_found_shape()
    {
        var (client, _, fileId) = await ImportSampleAsync("sample-pcm.wav");
        // Reassign the file's folder + file to a foreign owner and leave admin's group browse-only.
        var ownerId = Guid.NewGuid();
        await using (var conn = new NpgsqlConnection(_factory.ConnectionString))
        {
            await conn.OpenAsync();
            await using var cmd = new NpgsqlCommand(
                $"""
                INSERT INTO identity.users (id, username, primary_group_id)
                    VALUES ('{ownerId}', 'user-{ownerId:N}', '{SeedIds.DefaultGroup.Value}');
                UPDATE catalog.folders SET owner_id = '{ownerId}';
                UPDATE catalog.files SET owner_id = '{ownerId}' WHERE id = '{fileId}';
                INSERT INTO catalog.folder_access_grants (folder_id, group_id, can_browse, can_read, can_write, can_delete)
                    SELECT id, '{SeedIds.DefaultGroup.Value}', true, false, false, false FROM catalog.folders;
                """, conn);
            await cmd.ExecuteNonQueryAsync();
        }

        var res = await client.GetAsync($"/api/files/{fileId}/media");

        res.StatusCode.Should().Be(HttpStatusCode.NotFound,
            "denied reads must not reveal that the media exists (FR-005/analysis I2)");
    }

    [Fact]
    public async Task Soft_deleted_entry_is_gone_from_streaming()
    {
        var (client, folderId, fileId) = await ImportSampleAsync("sample-pcm.wav");
        (await client.DeleteAsync($"/api/folders/{folderId}")).EnsureSuccessStatusCode();

        var res = await client.GetAsync($"/api/files/{fileId}/media");

        res.StatusCode.Should().Be(HttpStatusCode.NotFound,
            "a concurrent soft delete ends access (spec edge case, analysis C2)");
    }

    [Fact]
    public async Task Media_flag_off_hides_streaming()
    {
        var (_, _, fileId) = await ImportSampleAsync("sample-pcm.wav");
        using var flagged = _factory.WithWebHostBuilder(b =>
            b.ConfigureAppConfiguration((_, cfg) => cfg.AddInMemoryCollection(
                new Dictionary<string, string?> { ["FeatureManagement:Media"] = "false" })));
        var client = flagged.CreateClient();
        var login = await client.PostAsJsonAsync("/api/auth/login",
            new { username = CatalogApiFactory.Username, password = CatalogApiFactory.Password });
        login.EnsureSuccessStatusCode();

        var res = await client.GetAsync($"/api/files/{fileId}/media");

        res.StatusCode.Should().Be(HttpStatusCode.NotFound);
    }
}
