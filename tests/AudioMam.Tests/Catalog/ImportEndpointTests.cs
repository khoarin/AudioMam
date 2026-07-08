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
/// Sprint 9 T029 (US2) — POST /api/folders/{id}/files/import contract: 201 per format with the
/// applied name and media properties; ProblemDetails matrix (unsupported / corrupt / too large /
/// denied / not found); Media flag off hides the surface; multi-megabyte bodies stream. Written
/// first (Principle VIII); exercises the standard samples (Principle II).
/// </summary>
[Collection(CatalogDbCollection.Name)]
public sealed class ImportEndpointTests : IAsyncLifetime
{
    private readonly CatalogApiFactory _factory;

    public ImportEndpointTests(CatalogApiFactory factory) => _factory = factory;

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
        var part = new ByteArrayContent(bytes);
        content.Add(part, "file", fileName);
        return content;
    }

    private static Task<HttpResponseMessage> ImportAsync(HttpClient client, Guid folderId, string sampleName) =>
        client.PostAsync($"/api/folders/{folderId}/files/import",
            Multipart(File.ReadAllBytes(SamplePath(sampleName)), sampleName));

    private async Task<FolderResponse> CreateFolderAsync(HttpClient client, string name)
    {
        var res = await client.PostAsJsonAsync("/api/folders", new { name });
        res.StatusCode.Should().Be(HttpStatusCode.Created);
        return (await res.Content.ReadFromJsonAsync<FolderResponse>())!;
    }

    private static async Task<string?> CodeOf(HttpResponseMessage res)
    {
        var problem = await res.Content.ReadFromJsonAsync<Dictionary<string, object>>();
        return problem is not null && problem.TryGetValue("code", out var code) ? code.ToString() : null;
    }

    [Theory]
    [InlineData("sample-pcm.wav", "pcm_wav", 48_000, 2, 16, null)]
    [InlineData("sample-bwf.wav", "bwf", 48_000, 2, 16, null)]
    [InlineData("sample-mp2.mp2", "mpeg1_layer2", 48_000, 2, null, 256)]
    public async Task Each_standard_sample_imports_with_correct_properties(
        string sample, string format, int rate, int channels, int? bitDepth, int? bitRate)
    {
        var client = await _factory.CreateAuthenticatedClientAsync();
        var folder = await CreateFolderAsync(client, $"Import {sample}");

        var res = await ImportAsync(client, folder.Id, sample);

        res.StatusCode.Should().Be(HttpStatusCode.Created);
        var file = (await res.Content.ReadFromJsonAsync<FileResponse>())!;
        file.Name.Should().Be(sample, "the entry is named after the source file");
        file.FolderId.Should().Be(folder.Id);
        file.Media.Should().NotBeNull();
        file.Media!.Format.Should().Be(format);
        file.Media.SampleRateHz.Should().Be(rate);
        file.Media.Channels.Should().Be(channels);
        file.Media.BitDepth.Should().Be(bitDepth);
        file.Media.BitRateKbps.Should().Be(bitRate);
        file.Media.DurationMs.Should().BeCloseTo(5_000, 200);
        file.Media.SourceFileName.Should().Be(sample);
    }

    [Fact]
    public async Task Bwf_import_lifts_the_vietnamese_bext_description_into_the_title()
    {
        var client = await _factory.CreateAuthenticatedClientAsync();
        var folder = await CreateFolderAsync(client, "BWF title");

        var res = await ImportAsync(client, folder.Id, "sample-bwf.wav");

        var file = (await res.Content.ReadFromJsonAsync<FileResponse>())!;
        file.Title.Should().Be("Mẫu âm thanh BWF – Đài phát thanh Việt Nam");
    }

    [Fact]
    public async Task Reimporting_the_same_file_auto_uniquifies_the_name()
    {
        var client = await _factory.CreateAuthenticatedClientAsync();
        var folder = await CreateFolderAsync(client, "Dedup");
        (await ImportAsync(client, folder.Id, "sample-pcm.wav")).StatusCode.Should().Be(HttpStatusCode.Created);

        var second = await ImportAsync(client, folder.Id, "sample-pcm.wav");

        second.StatusCode.Should().Be(HttpStatusCode.Created, "collisions never fail an import");
        (await second.Content.ReadFromJsonAsync<FileResponse>())!.Name.Should().Be("sample-pcm.wav (2)");
    }

    [Fact]
    public async Task Unsupported_content_is_rejected_with_no_partial_state()
    {
        var client = await _factory.CreateAuthenticatedClientAsync();
        var folder = await CreateFolderAsync(client, "Rejects");

        var res = await ImportAsync(client, folder.Id, "sample-fake.wav");

        res.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        (await CodeOf(res)).Should().Be("catalog.media.unsupported_format");
        await AssertNoFilesAsync(folder.Id);
    }

    [Fact]
    public async Task Corrupt_content_is_rejected_with_no_partial_state()
    {
        var client = await _factory.CreateAuthenticatedClientAsync();
        var folder = await CreateFolderAsync(client, "Corrupt");

        var res = await ImportAsync(client, folder.Id, "sample-truncated.wav");

        res.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        (await CodeOf(res)).Should().Be("catalog.media.corrupt_content");
        await AssertNoFilesAsync(folder.Id);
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

        var res = await client.PostAsync($"/api/folders/{folder.Id}/files/import",
            Multipart(new byte[5_000], "big.wav"));

        (await CodeOf(res)).Should().Be("catalog.media.too_large");
        res.StatusCode.Should().Be(HttpStatusCode.RequestEntityTooLarge);
    }

    [Fact]
    public async Task Import_into_a_browse_only_folder_is_denied()
    {
        var client = await _factory.CreateAuthenticatedClientAsync();
        var ownerId = Guid.NewGuid();
        var folderId = Guid.NewGuid();
        await using (var conn = new NpgsqlConnection(_factory.ConnectionString))
        {
            await conn.OpenAsync();
            await using var cmd = new NpgsqlCommand(
                $"""
                INSERT INTO identity.users (id, username, primary_group_id)
                    VALUES ('{ownerId}', 'user-{ownerId:N}', '{SeedIds.DefaultGroup.Value}');
                INSERT INTO catalog.folders (id, name, name_key, parent_id, owner_id, is_personal, depth)
                    VALUES ('{folderId}', 'Foreign', 'foreign', NULL, '{ownerId}', false, 1);
                INSERT INTO catalog.folder_access_grants (folder_id, group_id, can_browse, can_read, can_write, can_delete)
                    VALUES ('{folderId}', '{SeedIds.DefaultGroup.Value}', true, true, false, false);
                """, conn);
            await cmd.ExecuteNonQueryAsync();
        }

        var res = await ImportAsync(client, folderId, "sample-pcm.wav");

        res.StatusCode.Should().Be(HttpStatusCode.Forbidden);
        (await CodeOf(res)).Should().Be("catalog.access.denied");
    }

    [Fact]
    public async Task Unknown_folder_returns_not_found()
    {
        var client = await _factory.CreateAuthenticatedClientAsync();

        var res = await ImportAsync(client, Guid.NewGuid(), "sample-pcm.wav");

        res.StatusCode.Should().Be(HttpStatusCode.NotFound);
    }

    [Fact]
    public async Task Media_flag_off_hides_the_import_surface()
    {
        using var flagged = _factory.WithWebHostBuilder(b =>
            b.ConfigureAppConfiguration((_, cfg) => cfg.AddInMemoryCollection(
                new Dictionary<string, string?> { ["FeatureManagement:Media"] = "false" })));
        var client = flagged.CreateClient();
        var login = await client.PostAsJsonAsync("/api/auth/login",
            new { username = CatalogApiFactory.Username, password = CatalogApiFactory.Password });
        login.EnsureSuccessStatusCode();
        var folder = await CreateFolderAsync(client, "Flag off");

        var res = await ImportAsync(client, folder.Id, "sample-pcm.wav");

        res.StatusCode.Should().Be(HttpStatusCode.NotFound, "Principle III — hidden while the flag is off");
    }

    [Fact]
    public async Task Multi_megabyte_bodies_stream_through()
    {
        // A structurally valid 8 MiB PCM WAV built in memory (header + zero data) — proves the
        // endpoint streams larger-than-buffer bodies; the full 2 GiB check is the staging item T053.
        const int dataSize = 8 * 1024 * 1024;
        using var ms = new MemoryStream();
        using (var w = new BinaryWriter(ms, System.Text.Encoding.ASCII, leaveOpen: true))
        {
            w.Write("RIFF"u8); w.Write(4 + 8 + 16 + 8 + dataSize);
            w.Write("WAVE"u8);
            w.Write("fmt "u8); w.Write(16);
            w.Write((short)1); w.Write((short)2); w.Write(48_000); w.Write(192_000);
            w.Write((short)4); w.Write((short)16);
            w.Write("data"u8); w.Write(dataSize);
            w.Write(new byte[dataSize]);
        }
        var client = await _factory.CreateAuthenticatedClientAsync();
        var folder = await CreateFolderAsync(client, "Streamed");

        var res = await client.PostAsync($"/api/folders/{folder.Id}/files/import",
            Multipart(ms.ToArray(), "large.wav"));

        res.StatusCode.Should().Be(HttpStatusCode.Created);
        var file = (await res.Content.ReadFromJsonAsync<FileResponse>())!;
        file.Media!.SizeBytes.Should().Be(44 + dataSize);
    }

    private async Task AssertNoFilesAsync(Guid folderId)
    {
        await using var conn = new NpgsqlConnection(_factory.ConnectionString);
        await conn.OpenAsync();
        await using var cmd = new NpgsqlCommand(
            $"SELECT count(*) FROM catalog.files WHERE folder_id = '{folderId}'", conn);
        ((long)(await cmd.ExecuteScalarAsync())!).Should().Be(0, "failed imports leave no partial state");
    }
}
