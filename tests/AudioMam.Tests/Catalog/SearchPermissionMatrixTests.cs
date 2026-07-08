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
}
