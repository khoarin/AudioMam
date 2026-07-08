using System.Net.Http.Json;
using System.Text.Json;
using AudioMam.Infrastructure.Persistence;
using FluentAssertions;
using Npgsql;
using Xunit;

namespace AudioMam.Tests.Catalog;

/// <summary>
/// Sprint 13 T026 (feature 021) — search visibility matrix (FR-009/FR-010): a file appears only in a
/// browsable folder; detail-field matches and the returned title require the read right; trashed and
/// deleted-folder rows never appear. Foreign folders are seeded with group grants; admin (a member of
/// the Default group) is the probe actor. Written first (Principle VIII).
/// </summary>
[Collection(CatalogDbCollection.Name)]
public sealed class SearchPermissionMatrixTests(CatalogApiFactory factory) : IAsyncLifetime
{
    Task IAsyncLifetime.InitializeAsync() => factory.ResetAsync();

    Task IAsyncLifetime.DisposeAsync() => Task.CompletedTask;

    /// <summary>Seed a foreign-owned folder + one file, granting the Default group the given rights
    /// (no grant row when both are false). Returns the file id.</summary>
    private async Task<Guid> SeedForeignFileAsync(
        bool browse, bool read, string name, string? title = null, string? description = null,
        bool deleted = false)
    {
        var ownerId = Guid.NewGuid();
        var folderId = Guid.NewGuid();
        var fileId = Guid.NewGuid();
        var grantSql = browse || read
            ? "INSERT INTO catalog.folder_access_grants (folder_id, group_id, can_browse, can_read, can_write, can_delete) " +
              $"VALUES ('{folderId}', '{SeedIds.DefaultGroup.Value}', {browse.ToString().ToLowerInvariant()}, " +
              $"{read.ToString().ToLowerInvariant()}, false, false);"
            : string.Empty;

        await using var conn = new NpgsqlConnection(factory.ConnectionString);
        await conn.OpenAsync();
        await using var cmd = new NpgsqlCommand(
            $"""
            INSERT INTO identity.users (id, username, primary_group_id)
                VALUES ('{ownerId}', 'user-{ownerId:N}', '{SeedIds.DefaultGroup.Value}');
            INSERT INTO catalog.folders (id, name, name_key, parent_id, owner_id, is_personal, depth)
                VALUES ('{folderId}', 'Foreign', 'foreign-{folderId:N}', NULL, '{ownerId}', false, 1);
            INSERT INTO catalog.files (id, folder_id, name, name_key, title, description, owner_id, group_id, category_id, status_id, is_deleted)
                VALUES ('{fileId}', '{folderId}', $${name}$$, lower(normalize($${name}$$, NFC)),
                        {(title is null ? "NULL" : $"$${title}$$")}, {(description is null ? "NULL" : $"$${description}$$")},
                        '{ownerId}', '{SeedIds.DefaultGroup.Value}', '{SeedIds.UncategorizedCategory.Value}',
                        '{SeedIds.StatusNew.Value}', {deleted.ToString().ToLowerInvariant()});
            {grantSql}
            """, conn);
        await cmd.ExecuteNonQueryAsync();
        return fileId;
    }

    private async Task<JsonElement> SearchAsync(string q)
    {
        var client = await factory.CreateAuthenticatedClientAsync();
        var response = await client.GetAsync($"/api/search?q={Uri.EscapeDataString(q)}");
        response.EnsureSuccessStatusCode();
        return JsonDocument.Parse(await response.Content.ReadAsStringAsync()).RootElement.GetProperty("results");
    }

    private static IEnumerable<string> FileIds(JsonElement results) =>
        results.EnumerateArray().Select(r => r.GetProperty("fileId").GetString()!);

    [Fact]
    public async Task A_file_in_an_ungranted_folder_never_appears()
    {
        await SeedForeignFileAsync(browse: false, read: false, name: "secret.wav", title: "Secret weather");

        (await SearchAsync("weather")).GetArrayLength().Should().Be(0);
    }

    [Fact]
    public async Task A_readable_file_appears_with_its_title()
    {
        var file = await SeedForeignFileAsync(browse: true, read: true, name: "wx.wav", title: "Weather report");

        var results = await SearchAsync("weather");

        FileIds(results).Should().Contain(file.ToString());
        results.EnumerateArray().Single().GetProperty("title").GetString().Should().Be("Weather report");
    }

    [Fact]
    public async Task A_browse_only_name_match_appears_with_the_title_withheld()
    {
        var file = await SeedForeignFileAsync(browse: true, read: false, name: "weatherwatch.wav", title: "Bản tin");

        var results = await SearchAsync("weatherwatch");

        FileIds(results).Should().Contain(file.ToString());
        results.EnumerateArray().Single().GetProperty("title").ValueKind.Should().Be(JsonValueKind.Null);
    }

    [Fact]
    public async Task A_browse_only_detail_field_match_does_not_surface()
    {
        // The term is only in the description — invisible without the read right.
        await SeedForeignFileAsync(browse: true, read: false, name: "x.wav", title: "Bản tin",
            description: "about weatherhidden today");

        (await SearchAsync("weatherhidden")).GetArrayLength().Should().Be(0);
    }

    [Fact]
    public async Task A_trashed_file_never_appears()
    {
        await SeedForeignFileAsync(browse: true, read: true, name: "gone.wav", title: "Weather gone", deleted: true);

        (await SearchAsync("weather")).GetArrayLength().Should().Be(0);
    }

    // --- Sprint 14 (feature 022): the new result columns and read-level filters never leak (SC-007) ---

    private async Task SeedMediaAsync(Guid fileId, long durationMs)
    {
        await using var conn = new NpgsqlConnection(factory.ConnectionString);
        await conn.OpenAsync();
        await using var cmd = new NpgsqlCommand(
            "INSERT INTO catalog.file_media (file_id, format, duration_ms, sample_rate_hz, channels, bit_depth, size_bytes, source_file_name, imported_at, imported_by) " +
            $"VALUES ('{fileId}', 'pcm_wav', {durationMs}, 48000, 2, 16, 1000000, 'src.wav', now(), '{SeedIds.AdminUser.Value}');", conn);
        await cmd.ExecuteNonQueryAsync();
    }

    [Fact]
    public async Task Read_level_columns_are_withheld_for_a_browse_only_result()
    {
        var file = await SeedForeignFileAsync(browse: true, read: false, name: "weathermedia.wav", title: "Bản tin");
        await SeedMediaAsync(file, durationMs: 900_000);

        var row = (await SearchAsync("weathermedia")).EnumerateArray().Single();

        row.GetProperty("statusCode").ValueKind.Should().NotBe(JsonValueKind.Null); // browse-level present
        row.GetProperty("title").ValueKind.Should().Be(JsonValueKind.Null);         // read-level withheld
        row.GetProperty("durationMs").ValueKind.Should().Be(JsonValueKind.Null);    // read-level withheld
    }

    [Fact]
    public async Task A_read_level_filter_does_not_surface_a_browse_only_file()
    {
        var file = await SeedForeignFileAsync(browse: true, read: false, name: "weatherlong.wav", title: "Bản tin");
        await SeedMediaAsync(file, durationMs: 900_000);

        // A duration filter is read-gated, so a browse-only file must not surface even though it matches
        // the query and the range — filtering by a hidden attribute cannot reveal the file's existence.
        var client = await factory.CreateAuthenticatedClientAsync();
        var response = await client.GetAsync("/api/search?q=weatherlong&durationFromSec=1");
        response.EnsureSuccessStatusCode();
        JsonDocument.Parse(await response.Content.ReadAsStringAsync())
            .RootElement.GetProperty("results").GetArrayLength().Should().Be(0);
    }
}
