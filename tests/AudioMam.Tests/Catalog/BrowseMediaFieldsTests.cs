using System.Net;
using System.Net.Http.Json;
using AudioMam.Infrastructure.Persistence;
using FluentAssertions;
using Npgsql;
using Xunit;

namespace AudioMam.Tests.Catalog;

/// <summary>
/// Sprint 9 T014 (US1) — folder browse returns file entries in Vietnamese-aware alphabetical
/// order (V5 ICU collation, id tiebreaker) with a nullable <c>media</c> object per entry
/// (FR-001/FR-004); soft-deleted entries never appear; browse-without-read lists entries but the
/// detail endpoint stays hidden (FR-005, Sprint 8 rule). Written first (Principle VIII).
/// </summary>
[Collection(CatalogDbCollection.Name)]
public sealed class BrowseMediaFieldsTests : IAsyncLifetime
{
    private readonly CatalogApiFactory _factory;

    public BrowseMediaFieldsTests(CatalogApiFactory factory) => _factory = factory;

    Task IAsyncLifetime.InitializeAsync() => _factory.ResetAsync();

    Task IAsyncLifetime.DisposeAsync() => Task.CompletedTask;

    private sealed record FolderResponse(Guid Id, string Name);

    private sealed record MediaResponse(
        string Format, long DurationMs, int SampleRateHz, int Channels,
        int? BitDepth, int? BitRateKbps, long SizeBytes, string SourceFileName);

    private sealed record FileResponse(Guid Id, string Name, string? Title, MediaResponse? Media);

    private sealed record ContentsResponse(List<FolderResponse> Folders, List<FileResponse> Files);

    private async Task<FolderResponse> CreateFolderAsync(HttpClient client, string name)
    {
        var res = await client.PostAsJsonAsync("/api/folders", new { name });
        res.StatusCode.Should().Be(HttpStatusCode.Created);
        return (await res.Content.ReadFromJsonAsync<FolderResponse>())!;
    }

    private async Task<Guid> CreateFileAsync(HttpClient client, Guid folderId, string name)
    {
        var res = await client.PostAsJsonAsync($"/api/folders/{folderId}/files", new { name });
        res.StatusCode.Should().Be(HttpStatusCode.Created);
        var body = await res.Content.ReadFromJsonAsync<Dictionary<string, object>>();
        return Guid.Parse(body!["id"].ToString()!);
    }

    private async Task ExecAsync(string sql)
    {
        await using var conn = new NpgsqlConnection(_factory.ConnectionString);
        await conn.OpenAsync();
        await using var cmd = new NpgsqlCommand(sql, conn);
        await cmd.ExecuteNonQueryAsync();
    }

    [Fact]
    public async Task Files_list_in_vietnamese_alphabetical_order_with_null_media()
    {
        var client = await _factory.CreateAuthenticatedClientAsync();
        var folder = await CreateFolderAsync(client, "Kho âm thanh");
        // Created deliberately out of order. The đ/d pair discriminates the Vietnamese collation
        // from en_US/C: vi treats đ as a distinct letter AFTER all d-words (dương cầm < đàn bầu),
        // while en_US treats đ as a d-variant (đàn bầu < dương cầm) and C sorts bytes.
        await CreateFileAsync(client, folder.Id, "Ca nhạc");
        await CreateFileAsync(client, folder.Id, "đàn bầu");
        await CreateFileAsync(client, folder.Id, "Âm thanh");
        await CreateFileAsync(client, folder.Id, "dương cầm");
        await CreateFileAsync(client, folder.Id, "bản tin");

        var contents = await client.GetFromJsonAsync<ContentsResponse>($"/api/folders/{folder.Id}/contents");

        contents!.Files.Select(f => f.Name).Should().Equal(
            "Âm thanh", "bản tin", "Ca nhạc", "dương cầm", "đàn bầu");
        contents.Files.Should().OnlyContain(f => f.Media == null,
            "entries created without import are empty entries (FR-004)");
    }

    [Fact]
    public async Task Media_bearing_entries_expose_their_technical_properties()
    {
        var client = await _factory.CreateAuthenticatedClientAsync();
        var folder = await CreateFolderAsync(client, "Media");
        var fileId = await CreateFileAsync(client, folder.Id, "sample-bwf");
        await ExecAsync(
            "INSERT INTO catalog.file_media (file_id, format, duration_ms, sample_rate_hz, channels, " +
            $"bit_depth, bit_rate_kbps, size_bytes, source_file_name, imported_by) VALUES ('{fileId}', " +
            $"'bwf', 5000, 48000, 2, 16, NULL, 960654, 'sample-bwf.wav', '{SeedIds.AdminUser.Value}')");

        var contents = await client.GetFromJsonAsync<ContentsResponse>($"/api/folders/{folder.Id}/contents");

        var file = contents!.Files.Should().ContainSingle().Subject;
        file.Media.Should().NotBeNull();
        file.Media!.Format.Should().Be("bwf");
        file.Media.DurationMs.Should().Be(5000);
        file.Media.SampleRateHz.Should().Be(48000);
        file.Media.Channels.Should().Be(2);
        file.Media.BitDepth.Should().Be(16);
        file.Media.BitRateKbps.Should().BeNull();
        file.Media.SizeBytes.Should().Be(960654);
        file.Media.SourceFileName.Should().Be("sample-bwf.wav");
    }

    [Fact]
    public async Task Soft_deleted_entries_never_appear_in_contents()
    {
        var client = await _factory.CreateAuthenticatedClientAsync();
        var folder = await CreateFolderAsync(client, "Trash-bound");
        var keep = await CreateFileAsync(client, folder.Id, "keep");
        var gone = await CreateFileAsync(client, folder.Id, "gone");
        await ExecAsync($"UPDATE catalog.files SET is_deleted = true, deleted_at = now() WHERE id = '{gone}'");

        var contents = await client.GetFromJsonAsync<ContentsResponse>($"/api/folders/{folder.Id}/contents");

        contents!.Files.Select(f => f.Id).Should().Equal(keep);
    }

    [Fact]
    public async Task Browse_without_read_lists_entries_but_hides_details()
    {
        var client = await _factory.CreateAuthenticatedClientAsync();

        // Foreign-owned folder with a file; admin's group holds browse ONLY (Sprint 8 rule:
        // listing needs browse, the detail endpoint needs read).
        var ownerId = Guid.NewGuid();
        var folderId = Guid.NewGuid();
        var fileId = Guid.NewGuid();
        await ExecAsync(
            $"""
            INSERT INTO identity.users (id, username, primary_group_id)
                VALUES ('{ownerId}', 'user-{ownerId:N}', '{SeedIds.DefaultGroup.Value}');
            INSERT INTO catalog.folders (id, name, name_key, parent_id, owner_id, is_personal, depth)
                VALUES ('{folderId}', 'Foreign', 'foreign', NULL, '{ownerId}', false, 1);
            INSERT INTO catalog.files (id, folder_id, name, name_key, title, owner_id, group_id, category_id, status_id, is_deleted)
                VALUES ('{fileId}', '{folderId}', 'Theirs', 'theirs', NULL, '{ownerId}',
                        '{SeedIds.DefaultGroup.Value}', '{SeedIds.UncategorizedCategory.Value}', '{SeedIds.StatusNew.Value}', false);
            INSERT INTO catalog.folder_access_grants (folder_id, group_id, can_browse, can_read, can_write, can_delete)
                VALUES ('{folderId}', '{SeedIds.DefaultGroup.Value}', true, false, false, false);
            """);

        var contents = await client.GetFromJsonAsync<ContentsResponse>($"/api/folders/{folderId}/contents");
        contents!.Files.Should().ContainSingle().Which.Name.Should().Be("Theirs");

        var detail = await client.GetAsync($"/api/files/{fileId}");
        detail.StatusCode.Should().Be(HttpStatusCode.NotFound,
            "denied reads must use the not-found shape without exposing content (FR-005)");
    }
}
