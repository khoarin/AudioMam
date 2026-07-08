using System.Net;
using System.Net.Http.Json;
using AudioMam.Infrastructure.Persistence;
using FluentAssertions;
using Npgsql;
using Xunit;

namespace AudioMam.Tests.Catalog;

/// <summary>
/// Sprint 9 T048 (polish) — cross-cutting allow/deny matrix over the media surface: list
/// (browse), stream (read), import (write) for owner / member-with-right / member-without-right,
/// with denied reads answering not-found and denied writes answering 403 (FR-005, spec SC-004
/// analog). Foreign ownership is seeded at the database level; admin is the probe actor.
/// </summary>
[Collection(CatalogDbCollection.Name)]
public sealed class MediaPermissionMatrixTests : IAsyncLifetime
{
    private readonly CatalogApiFactory _factory;

    public MediaPermissionMatrixTests(CatalogApiFactory factory) => _factory = factory;

    Task IAsyncLifetime.InitializeAsync() => _factory.ResetAsync();

    Task IAsyncLifetime.DisposeAsync() => Task.CompletedTask;

    private sealed record ContentsResponse(List<Dictionary<string, object>> Folders, List<Dictionary<string, object>> Files);

    private static string SamplePath(string name) =>
        Path.Combine(AppContext.BaseDirectory, "TestData", "samples", name);

    /// <summary>Foreign folder holding one imported-style file (media row + blob is not needed
    /// for the permission outcomes; streaming stops at the rights check).</summary>
    private async Task<(Guid FolderId, Guid FileId)> SeedForeignFolderWithFileAsync(
        bool browse, bool read, bool write)
    {
        var ownerId = Guid.NewGuid();
        var folderId = Guid.NewGuid();
        var fileId = Guid.NewGuid();
        // A non-member has NO grant row (an all-false grant is domain-invalid).
        var grantSql = browse || read || write
            ? "INSERT INTO catalog.folder_access_grants (folder_id, group_id, can_browse, can_read, can_write, can_delete) " +
              $"VALUES ('{folderId}', '{SeedIds.DefaultGroup.Value}', " +
              $"{browse.ToString().ToLowerInvariant()}, {read.ToString().ToLowerInvariant()}, " +
              $"{write.ToString().ToLowerInvariant()}, false);"
            : string.Empty;
        await using var conn = new NpgsqlConnection(_factory.ConnectionString);
        await conn.OpenAsync();
        await using var cmd = new NpgsqlCommand(
            $"""
            INSERT INTO identity.users (id, username, primary_group_id)
                VALUES ('{ownerId}', 'user-{ownerId:N}', '{SeedIds.DefaultGroup.Value}');
            INSERT INTO catalog.folders (id, name, name_key, parent_id, owner_id, is_personal, depth)
                VALUES ('{folderId}', 'Foreign', 'foreign-{folderId:N}', NULL, '{ownerId}', false, 1);
            INSERT INTO catalog.files (id, folder_id, name, name_key, title, owner_id, group_id, category_id, status_id, is_deleted)
                VALUES ('{fileId}', '{folderId}', 'Theirs', 'theirs', NULL, '{ownerId}',
                        '{SeedIds.DefaultGroup.Value}', '{SeedIds.UncategorizedCategory.Value}', '{SeedIds.StatusNew.Value}', false);
            INSERT INTO catalog.file_media (file_id, format, duration_ms, sample_rate_hz, channels, bit_depth, size_bytes, source_file_name, imported_by)
                VALUES ('{fileId}', 'pcm_wav', 5000, 48000, 2, 16, 960044, 'theirs.wav', '{ownerId}');
            {grantSql}
            """, conn);
        await cmd.ExecuteNonQueryAsync();
        return (folderId, fileId);
    }

    private static MultipartFormDataContent SampleUpload() => new()
    {
        { new ByteArrayContent(File.ReadAllBytes(SamplePath("sample-pcm.wav"))), "file", "sample-pcm.wav" },
    };

    [Fact]
    public async Task Owner_holds_every_media_action()
    {
        var client = await _factory.CreateAuthenticatedClientAsync();
        var folder = (await (await client.PostAsJsonAsync("/api/folders", new { name = "Mine" }))
            .Content.ReadFromJsonAsync<Dictionary<string, object>>())!;
        var folderId = Guid.Parse(folder["id"].ToString()!);

        var import = await client.PostAsync($"/api/folders/{folderId}/files/import", SampleUpload());
        import.StatusCode.Should().Be(HttpStatusCode.Created);
        var fileId = (await import.Content.ReadFromJsonAsync<Dictionary<string, object>>())!["id"].ToString();

        (await client.GetAsync($"/api/folders/{folderId}/contents")).StatusCode.Should().Be(HttpStatusCode.OK);
        (await client.GetAsync($"/api/files/{fileId}/media")).StatusCode.Should().Be(HttpStatusCode.OK);
    }

    [Fact]
    public async Task Member_with_browse_and_read_can_list_and_stream_but_not_import()
    {
        var client = await _factory.CreateAuthenticatedClientAsync();
        var (folderId, fileId) = await SeedForeignFolderWithFileAsync(browse: true, read: true, write: false);

        (await client.GetAsync($"/api/folders/{folderId}/contents")).StatusCode.Should().Be(HttpStatusCode.OK);

        // Read allowed — the rights gate passes; the seeded row has no blob so the store reports
        // no_media (404 with the media code), which proves we got PAST the permission check.
        var stream = await client.GetAsync($"/api/files/{fileId}/media");
        var problem = await stream.Content.ReadFromJsonAsync<Dictionary<string, object>>();
        problem!["code"].ToString().Should().Be("catalog.media.no_media");

        // Sprint 12 (feature 019): download & export are read-gated too — the read passes, then the
        // missing blob reports no_media, proving we got past the permission check.
        var download = await client.GetAsync($"/api/files/{fileId}/download");
        (await download.Content.ReadFromJsonAsync<Dictionary<string, object>>())!["code"].ToString()
            .Should().Be("catalog.media.no_media");
        var export = await client.PostAsync($"/api/files/{fileId}/export", content: null);
        (await export.Content.ReadFromJsonAsync<Dictionary<string, object>>())!["code"].ToString()
            .Should().Be("catalog.media.no_media");

        var import = await client.PostAsync($"/api/folders/{folderId}/files/import", SampleUpload());
        import.StatusCode.Should().Be(HttpStatusCode.Forbidden);
        (await import.Content.ReadFromJsonAsync<Dictionary<string, object>>())!["code"].ToString()
            .Should().Be("catalog.access.denied");
    }

    [Fact]
    public async Task Member_with_browse_only_lists_but_streaming_answers_not_found()
    {
        var client = await _factory.CreateAuthenticatedClientAsync();
        var (folderId, fileId) = await SeedForeignFolderWithFileAsync(browse: true, read: false, write: false);

        var contents = await client.GetFromJsonAsync<ContentsResponse>($"/api/folders/{folderId}/contents");
        contents!.Files.Should().HaveCount(1);

        var stream = await client.GetAsync($"/api/files/{fileId}/media");
        stream.StatusCode.Should().Be(HttpStatusCode.NotFound);
        (await stream.Content.ReadFromJsonAsync<Dictionary<string, object>>())!["code"].ToString()
            .Should().Be("catalog.file.not_found", "denied reads never reveal the media exists");

        // Sprint 12 (feature 019): download & export are denied identically (not-found shape).
        (await client.GetAsync($"/api/files/{fileId}/download")).StatusCode.Should().Be(HttpStatusCode.NotFound);
        (await client.PostAsync($"/api/files/{fileId}/export", content: null)).StatusCode.Should().Be(HttpStatusCode.NotFound);
    }

    [Fact]
    public async Task Non_member_gets_not_found_for_everything()
    {
        var client = await _factory.CreateAuthenticatedClientAsync();
        var (folderId, fileId) = await SeedForeignFolderWithFileAsync(browse: false, read: false, write: false);

        (await client.GetAsync($"/api/folders/{folderId}/contents")).StatusCode.Should().Be(HttpStatusCode.NotFound);
        (await client.GetAsync($"/api/files/{fileId}/media")).StatusCode.Should().Be(HttpStatusCode.NotFound);
        (await client.GetAsync($"/api/files/{fileId}/download")).StatusCode.Should().Be(HttpStatusCode.NotFound);
        (await client.PostAsync($"/api/files/{fileId}/export", content: null)).StatusCode.Should().Be(HttpStatusCode.NotFound);
        (await client.PostAsync($"/api/folders/{folderId}/files/import", SampleUpload()))
            .StatusCode.Should().Be(HttpStatusCode.NotFound, "no grant at all hides the folder entirely");
    }

    // --- Sprint 11 (feature 018, T035): rows for the metadata / status / history surface ---

    private static readonly object MinimalMetadata = new
    {
        title = "Đổi",
        groupId = SeedIds.DefaultGroup.Value,
        categoryId = SeedIds.UncategorizedCategory.Value,
    };

    [Fact]
    public async Task Member_with_read_views_history_but_cannot_save_metadata_or_change_status()
    {
        var client = await _factory.CreateAuthenticatedClientAsync();
        var (_, fileId) = await SeedForeignFolderWithFileAsync(browse: true, read: true, write: false);

        (await client.GetAsync($"/api/files/{fileId}/history")).StatusCode.Should().Be(HttpStatusCode.OK);

        var save = await client.PatchAsJsonAsync($"/api/files/{fileId}/metadata", MinimalMetadata);
        save.StatusCode.Should().Be(HttpStatusCode.Forbidden);
        (await save.Content.ReadFromJsonAsync<Dictionary<string, object>>())!["code"].ToString()
            .Should().Be("catalog.access.denied");

        var status = await client.PostAsJsonAsync($"/api/files/{fileId}/status",
            new { statusId = SeedIds.StatusReady.Value });
        status.StatusCode.Should().Be(HttpStatusCode.Forbidden);
    }

    [Fact]
    public async Task Member_with_write_saves_metadata_and_changes_status()
    {
        var client = await _factory.CreateAuthenticatedClientAsync();
        var (_, fileId) = await SeedForeignFolderWithFileAsync(browse: true, read: true, write: true);

        (await client.PatchAsJsonAsync($"/api/files/{fileId}/metadata", MinimalMetadata))
            .StatusCode.Should().Be(HttpStatusCode.OK);
        (await client.PostAsJsonAsync($"/api/files/{fileId}/status",
            new { statusId = SeedIds.StatusReady.Value })).StatusCode.Should().Be(HttpStatusCode.OK);
    }

    [Fact]
    public async Task Non_member_gets_not_found_for_the_metadata_surface_too()
    {
        var client = await _factory.CreateAuthenticatedClientAsync();
        var (_, fileId) = await SeedForeignFolderWithFileAsync(browse: false, read: false, write: false);

        (await client.GetAsync($"/api/files/{fileId}/history")).StatusCode.Should().Be(HttpStatusCode.NotFound);
        (await client.PatchAsJsonAsync($"/api/files/{fileId}/metadata", MinimalMetadata))
            .StatusCode.Should().Be(HttpStatusCode.NotFound);
        (await client.PostAsJsonAsync($"/api/files/{fileId}/status",
            new { statusId = SeedIds.StatusReady.Value })).StatusCode.Should().Be(HttpStatusCode.NotFound);
    }
}
