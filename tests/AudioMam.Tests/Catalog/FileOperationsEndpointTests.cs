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
/// Sprint 10 contract tests for the file-operation endpoints (feature 017): rename (T012, US1),
/// move (T022, US2), copy (T042, US4), links (T048, US5). Each story's tests are written RED
/// before the endpoint exists (Principle VIII). Error responses assert the stable RFC 7807 codes
/// the client localizes.
/// </summary>
[Collection(CatalogDbCollection.Name)]
public sealed class FileOperationsEndpointTests : IAsyncLifetime
{
    private readonly CatalogApiFactory _factory;

    public FileOperationsEndpointTests(CatalogApiFactory factory) => _factory = factory;

    Task IAsyncLifetime.InitializeAsync() => _factory.ResetAsync();

    Task IAsyncLifetime.DisposeAsync() => Task.CompletedTask;

    // --- shared helpers ---

    private static async Task<Guid> CreateFolderAsync(HttpClient client, string name)
    {
        var response = await client.PostAsJsonAsync("/api/folders", new { name });
        response.EnsureSuccessStatusCode();
        return Guid.Parse((await response.Content.ReadFromJsonAsync<Dictionary<string, object>>())!["id"].ToString()!);
    }

    private static async Task<Guid> CreateFileAsync(HttpClient client, Guid folderId, string name, string? title = null)
    {
        var response = await client.PostAsJsonAsync($"/api/folders/{folderId}/files", new { name, title });
        response.EnsureSuccessStatusCode();
        return Guid.Parse((await response.Content.ReadFromJsonAsync<Dictionary<string, object>>())!["id"].ToString()!);
    }

    private static async Task<string> ProblemCodeAsync(HttpResponseMessage response)
        => (await response.Content.ReadFromJsonAsync<Dictionary<string, object>>())!["code"].ToString()!;

    /// <summary>Foreign folder + file owned by another user, with an optional grant for the admin
    /// probe actor's group (same seeding shape as MediaPermissionMatrixTests).</summary>
    private async Task<(Guid FolderId, Guid FileId)> SeedForeignFolderWithFileAsync(
        bool browse = false, bool read = false, bool write = false, bool delete = false,
        string fileName = "Theirs")
    {
        var ownerId = Guid.NewGuid();
        var folderId = Guid.NewGuid();
        var fileId = Guid.NewGuid();
        var anyRight = browse || read || write || delete;
        var grantSql = anyRight
            ? "INSERT INTO catalog.folder_access_grants (folder_id, group_id, can_browse, can_read, can_write, can_delete) " +
              $"VALUES ('{folderId}', '{SeedIds.DefaultGroup.Value}', " +
              $"{browse.ToString().ToLowerInvariant()}, {read.ToString().ToLowerInvariant()}, " +
              $"{write.ToString().ToLowerInvariant()}, {delete.ToString().ToLowerInvariant()});"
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
                VALUES ('{fileId}', '{folderId}', '{fileName}', '{fileName.ToLowerInvariant()}', NULL, '{ownerId}',
                        '{SeedIds.DefaultGroup.Value}', '{SeedIds.UncategorizedCategory.Value}', '{SeedIds.StatusNew.Value}', false);
            {grantSql}
            """, conn);
        await cmd.ExecuteNonQueryAsync();
        return (folderId, fileId);
    }

    // ============================== US1 — Rename (T012) ==============================

    [Fact]
    public async Task Rename_updates_the_name_everywhere_and_persists()
    {
        var client = await _factory.CreateAuthenticatedClientAsync();
        var folderId = await CreateFolderAsync(client, "Kho A");
        var fileId = await CreateFileAsync(client, folderId, "original.wav", title: "Giữ nguyên");

        var response = await client.PatchAsJsonAsync($"/api/files/{fileId}", new { name = "Bản tin sáng.wav" });

        response.StatusCode.Should().Be(HttpStatusCode.OK);
        var dto = (await response.Content.ReadFromJsonAsync<Dictionary<string, object>>())!;
        dto["name"].ToString().Should().Be("Bản tin sáng.wav");
        dto["title"].ToString().Should().Be("Giữ nguyên", "rename never edits the title (clarification)");

        // Visible on the browse surface and on a fresh session (persistence).
        var second = await _factory.CreateAuthenticatedClientAsync();
        var got = (await second.GetFromJsonAsync<Dictionary<string, object>>($"/api/files/{fileId}"))!;
        got["name"].ToString().Should().Be("Bản tin sáng.wav");
    }

    [Fact]
    public async Task Rename_to_a_taken_name_is_refused_with_the_duplicate_code()
    {
        var client = await _factory.CreateAuthenticatedClientAsync();
        var folderId = await CreateFolderAsync(client, "Kho A");
        await CreateFileAsync(client, folderId, "taken.wav");
        var fileId = await CreateFileAsync(client, folderId, "free.wav");

        var response = await client.PatchAsJsonAsync($"/api/files/{fileId}", new { name = "TAKEN.wav" });

        response.StatusCode.Should().Be(HttpStatusCode.Conflict);
        (await ProblemCodeAsync(response)).Should().Be("catalog.file.duplicate_name");

        // Nothing changed.
        var got = (await client.GetFromJsonAsync<Dictionary<string, object>>($"/api/files/{fileId}"))!;
        got["name"].ToString().Should().Be("free.wav");
    }

    [Fact]
    public async Task Rename_to_its_own_name_with_different_casing_succeeds()
    {
        var client = await _factory.CreateAuthenticatedClientAsync();
        var folderId = await CreateFolderAsync(client, "Kho A");
        var fileId = await CreateFileAsync(client, folderId, "news.wav");

        var response = await client.PatchAsJsonAsync($"/api/files/{fileId}", new { name = "News.WAV" });

        response.StatusCode.Should().Be(HttpStatusCode.OK, "a same-key rename is a no-op casing fix, not a conflict");
        (await response.Content.ReadFromJsonAsync<Dictionary<string, object>>())!["name"].ToString()
            .Should().Be("News.WAV");
    }

    [Fact]
    public async Task Rename_without_the_write_right_is_denied_and_changes_nothing()
    {
        var client = await _factory.CreateAuthenticatedClientAsync();
        var (_, fileId) = await SeedForeignFolderWithFileAsync(browse: true, read: true, write: false);

        var response = await client.PatchAsJsonAsync($"/api/files/{fileId}", new { name = "hijack.wav" });

        response.StatusCode.Should().Be(HttpStatusCode.Forbidden);
        (await ProblemCodeAsync(response)).Should().Be("catalog.access.denied");
    }

    [Fact]
    public async Task Rename_in_an_invisible_folder_answers_not_found()
    {
        var client = await _factory.CreateAuthenticatedClientAsync();
        var (_, fileId) = await SeedForeignFolderWithFileAsync(); // no grants at all

        var response = await client.PatchAsJsonAsync($"/api/files/{fileId}", new { name = "hijack.wav" });

        response.StatusCode.Should().Be(HttpStatusCode.NotFound, "invisible targets never leak existence");
    }

    [Fact]
    public async Task Rename_of_a_missing_file_answers_not_found()
    {
        var client = await _factory.CreateAuthenticatedClientAsync();

        var response = await client.PatchAsJsonAsync($"/api/files/{Guid.NewGuid()}", new { name = "ghost.wav" });

        response.StatusCode.Should().Be(HttpStatusCode.NotFound);
        (await ProblemCodeAsync(response)).Should().Be("catalog.file.not_found");
    }

    // ============================== US2 — Move (T022) ==============================

    [Fact]
    public async Task Move_relocates_the_file_with_identity_and_metadata_intact()
    {
        var client = await _factory.CreateAuthenticatedClientAsync();
        var source = await CreateFolderAsync(client, "Kho A");
        var target = await CreateFolderAsync(client, "Kho B");
        var fileId = await CreateFileAsync(client, source, "Bản tin.wav", title: "Giữ nguyên");

        var response = await client.PostAsJsonAsync($"/api/files/{fileId}/move", new { targetFolderId = target });

        response.StatusCode.Should().Be(HttpStatusCode.OK);
        var dto = (await response.Content.ReadFromJsonAsync<Dictionary<string, object>>())!;
        dto["id"].ToString().Should().Be(fileId.ToString(), "moving never changes identity");
        dto["folderId"].ToString().Should().Be(target.ToString());
        dto["name"].ToString().Should().Be("Bản tin.wav");
        dto["title"].ToString().Should().Be("Giữ nguyên");
        dto["replacedLink"].ToString().Should().BeEquivalentTo("false");

        var sourceContents = (await client.GetFromJsonAsync<Dictionary<string, object>>($"/api/folders/{source}/contents"))!;
        sourceContents["files"].ToString().Should().Be("[]", "the file left the source folder");
        (await client.GetStringAsync($"/api/folders/{target}/contents")).Should().Contain(fileId.ToString());
    }

    [Fact]
    public async Task Move_with_a_name_collision_in_the_destination_is_refused()
    {
        var client = await _factory.CreateAuthenticatedClientAsync();
        var source = await CreateFolderAsync(client, "Kho A");
        var target = await CreateFolderAsync(client, "Kho B");
        await CreateFileAsync(client, target, "clash.wav");
        var fileId = await CreateFileAsync(client, source, "clash.wav");

        var response = await client.PostAsJsonAsync($"/api/files/{fileId}/move", new { targetFolderId = target });

        response.StatusCode.Should().Be(HttpStatusCode.Conflict);
        (await ProblemCodeAsync(response)).Should().Be("catalog.file.duplicate_name");

        // The file stayed put.
        var got = (await client.GetFromJsonAsync<Dictionary<string, object>>($"/api/files/{fileId}"))!;
        got["folderId"].ToString().Should().Be(source.ToString());
    }

    [Fact]
    public async Task Move_without_the_write_right_on_the_source_is_denied()
    {
        var client = await _factory.CreateAuthenticatedClientAsync();
        var ownTarget = await CreateFolderAsync(client, "Mine");
        var (_, foreignFileId) = await SeedForeignFolderWithFileAsync(browse: true, read: true, write: false);

        var response = await client.PostAsJsonAsync($"/api/files/{foreignFileId}/move", new { targetFolderId = ownTarget });

        response.StatusCode.Should().Be(HttpStatusCode.Forbidden);
        (await ProblemCodeAsync(response)).Should().Be("catalog.access.denied");
    }

    [Fact]
    public async Task Move_without_the_write_right_on_the_destination_is_denied()
    {
        var client = await _factory.CreateAuthenticatedClientAsync();
        var source = await CreateFolderAsync(client, "Mine");
        var fileId = await CreateFileAsync(client, source, "mine.wav");
        var (foreignFolderId, _) = await SeedForeignFolderWithFileAsync(browse: true, read: true, write: false);

        var response = await client.PostAsJsonAsync($"/api/files/{fileId}/move", new { targetFolderId = foreignFolderId });

        response.StatusCode.Should().Be(HttpStatusCode.Forbidden);
        (await ProblemCodeAsync(response)).Should().Be("catalog.access.denied");
    }

    [Fact]
    public async Task Move_to_a_missing_destination_answers_not_found()
    {
        var client = await _factory.CreateAuthenticatedClientAsync();
        var source = await CreateFolderAsync(client, "Kho A");
        var fileId = await CreateFileAsync(client, source, "orphan.wav");

        var response = await client.PostAsJsonAsync($"/api/files/{fileId}/move", new { targetFolderId = Guid.NewGuid() });

        response.StatusCode.Should().Be(HttpStatusCode.NotFound);
        (await ProblemCodeAsync(response)).Should().Be("catalog.folder.not_found");
    }

    // ============================== US4 — Copy (T042) ==============================

    [Fact]
    public async Task Copy_metadata_only_creates_an_empty_independent_entry()
    {
        var client = await _factory.CreateAuthenticatedClientAsync();
        var source = await CreateFolderAsync(client, "Kho A");
        var target = await CreateFolderAsync(client, "Kho B");
        var fileId = await CreateFileAsync(client, source, "Bản tin.wav", title: "Tiêu đề");

        var response = await client.PostAsJsonAsync($"/api/files/{fileId}/copy",
            new { targetFolderId = target, mode = "metadataOnly" });

        response.StatusCode.Should().Be(HttpStatusCode.Created);
        var dto = (await response.Content.ReadFromJsonAsync<Dictionary<string, object>>())!;
        dto["id"].ToString().Should().NotBe(fileId.ToString());
        dto["folderId"].ToString().Should().Be(target.ToString());
        dto["name"].ToString().Should().Be("Bản tin.wav");
        dto["title"].ToString().Should().Be("Tiêu đề", "the title is carried");
        (dto.TryGetValue("media", out var media) && media is not null && media.ToString() != "").Should()
            .BeFalse("a metadata-only copy has no audio");
    }

    [Fact]
    public async Task Copy_into_the_same_folder_derives_a_distinct_name()
    {
        var client = await _factory.CreateAuthenticatedClientAsync();
        var folderId = await CreateFolderAsync(client, "Kho A");
        var fileId = await CreateFileAsync(client, folderId, "News.wav");

        var response = await client.PostAsJsonAsync($"/api/files/{fileId}/copy",
            new { targetFolderId = folderId, mode = "metadataOnly" });

        response.StatusCode.Should().Be(HttpStatusCode.Created);
        (await response.Content.ReadFromJsonAsync<Dictionary<string, object>>())!["name"].ToString()
            .Should().Be("News (2).wav", "the documented derivation inserts ' (n)' before the extension");
    }

    [Fact]
    public async Task Copy_needs_read_on_source_and_write_on_destination()
    {
        var client = await _factory.CreateAuthenticatedClientAsync();
        var ownTarget = await CreateFolderAsync(client, "Mine");
        // Source is browse-only (no read) → the copy is denied.
        var (_, foreignFileId) = await SeedForeignFolderWithFileAsync(browse: true, read: false, write: false);

        var response = await client.PostAsJsonAsync($"/api/files/{foreignFileId}/copy",
            new { targetFolderId = ownTarget, mode = "metadataOnly" });

        response.StatusCode.Should().Be(HttpStatusCode.NotFound,
            "browse-only cannot even read the source metadata, so it reads as not-found");
    }

    // ============================== US5 — Links (T048) ==============================

    private sealed record ContentsResponse(List<Dictionary<string, object>> Folders, List<Dictionary<string, object>> Files);

    [Fact]
    public async Task Link_appears_in_the_destination_with_the_root_values_and_a_link_id()
    {
        var client = await _factory.CreateAuthenticatedClientAsync();
        var home = await CreateFolderAsync(client, "Kho A");
        var other = await CreateFolderAsync(client, "Kho B");
        var fileId = await CreateFileAsync(client, home, "Bản tin.wav", title: "Tiêu đề gốc");

        var link = await client.PostAsJsonAsync($"/api/files/{fileId}/links", new { folderId = other });
        link.StatusCode.Should().Be(HttpStatusCode.Created);

        var contents = await client.GetFromJsonAsync<ContentsResponse>($"/api/folders/{other}/contents");
        var row = contents!.Files.Should().ContainSingle().Subject;
        row["id"].ToString().Should().Be(fileId.ToString(), "the link resolves the root file");
        row["name"].ToString().Should().Be("Bản tin.wav");
        row["title"].ToString().Should().Be("Tiêu đề gốc");
        row["linkId"].ToString().Should().NotBeNullOrEmpty("a link row is marked with its linkId");
        row["folderId"].ToString().Should().Be(home.ToString(), "folderId stays the root's home folder");
    }

    [Fact]
    public async Task Link_into_the_files_own_folder_is_refused()
    {
        var client = await _factory.CreateAuthenticatedClientAsync();
        var home = await CreateFolderAsync(client, "Kho A");
        var fileId = await CreateFileAsync(client, home, "self.wav");

        var link = await client.PostAsJsonAsync($"/api/files/{fileId}/links", new { folderId = home });

        link.StatusCode.Should().Be(HttpStatusCode.Conflict);
        (await ProblemCodeAsync(link)).Should().Be("catalog.link.same_folder");
    }

    [Fact]
    public async Task Linking_the_same_file_twice_into_a_folder_is_refused()
    {
        var client = await _factory.CreateAuthenticatedClientAsync();
        var home = await CreateFolderAsync(client, "Kho A");
        var other = await CreateFolderAsync(client, "Kho B");
        var fileId = await CreateFileAsync(client, home, "once.wav");
        await client.PostAsJsonAsync($"/api/files/{fileId}/links", new { folderId = other });

        var again = await client.PostAsJsonAsync($"/api/files/{fileId}/links", new { folderId = other });

        again.StatusCode.Should().Be(HttpStatusCode.Conflict);
        (await ProblemCodeAsync(again)).Should().Be("catalog.link.duplicate");
    }

    [Fact]
    public async Task Link_whose_shown_name_collides_with_a_live_file_is_refused()
    {
        var client = await _factory.CreateAuthenticatedClientAsync();
        var home = await CreateFolderAsync(client, "Kho A");
        var other = await CreateFolderAsync(client, "Kho B");
        var fileId = await CreateFileAsync(client, home, "clash.wav");
        await CreateFileAsync(client, other, "clash.wav"); // a live file already shows that name

        var link = await client.PostAsJsonAsync($"/api/files/{fileId}/links", new { folderId = other });

        link.StatusCode.Should().Be(HttpStatusCode.Conflict);
        (await ProblemCodeAsync(link)).Should().Be("catalog.file.duplicate_name");
    }

    [Fact]
    public async Task Remove_link_deletes_only_the_appearance()
    {
        var client = await _factory.CreateAuthenticatedClientAsync();
        var home = await CreateFolderAsync(client, "Kho A");
        var other = await CreateFolderAsync(client, "Kho B");
        var fileId = await CreateFileAsync(client, home, "linked.wav");
        var linkId = (await (await client.PostAsJsonAsync($"/api/files/{fileId}/links", new { folderId = other }))
            .Content.ReadFromJsonAsync<Dictionary<string, object>>())!["id"].ToString();

        (await client.DeleteAsync($"/api/links/{linkId}")).StatusCode.Should().Be(HttpStatusCode.NoContent);

        // The appearance is gone from B; the root still lives in A.
        (await client.GetFromJsonAsync<ContentsResponse>($"/api/folders/{other}/contents"))!.Files.Should().BeEmpty();
        (await client.GetAsync($"/api/files/{fileId}")).StatusCode.Should().Be(HttpStatusCode.OK);
    }

    [Fact]
    public async Task Remove_of_a_missing_link_answers_not_found()
    {
        var client = await _factory.CreateAuthenticatedClientAsync();

        var response = await client.DeleteAsync($"/api/links/{Guid.NewGuid()}");

        response.StatusCode.Should().Be(HttpStatusCode.NotFound);
        (await ProblemCodeAsync(response)).Should().Be("catalog.link.not_found");
    }

    [Fact]
    public async Task Rename_is_hidden_while_the_FileOps_flag_is_off()
    {
        using var flagOff = _factory.WithWebHostBuilder(builder =>
            builder.ConfigureAppConfiguration((_, cfg) => cfg.AddInMemoryCollection(
                new Dictionary<string, string?> { ["FeatureManagement:FileOps"] = "false" })));
        var client = flagOff.CreateClient();
        var login = await client.PostAsJsonAsync("/api/auth/login",
            new { username = CatalogApiFactory.Username, password = CatalogApiFactory.Password });
        login.EnsureSuccessStatusCode();

        var response = await client.PatchAsJsonAsync($"/api/files/{Guid.NewGuid()}", new { name = "x.wav" });

        response.StatusCode.Should().Be(HttpStatusCode.NotFound, "a disabled flag is indistinguishable from absence");
    }
}
