using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using AudioMam.Infrastructure.Persistence;
using FluentAssertions;
using Microsoft.AspNetCore.Hosting;
using Microsoft.Extensions.Configuration;
using Npgsql;
using Xunit;

namespace AudioMam.Tests.Catalog;

/// <summary>
/// Sprint 11 US1/US3 contract tests (feature 018): the AM form save
/// (<c>PATCH /api/files/{id}/metadata</c>), the language pick-list (<c>GET /api/languages</c>),
/// and — extended by T028 — the history read (<c>GET /api/files/{id}/history</c>). Written RED
/// before the endpoints exist (Principle VIII).
/// </summary>
[Collection(CatalogDbCollection.Name)]
public sealed class MetadataEndpointTests(CatalogApiFactory factory) : IAsyncLifetime
{
    Task IAsyncLifetime.InitializeAsync() => factory.ResetAsync();

    Task IAsyncLifetime.DisposeAsync() => Task.CompletedTask;

    private static readonly object SampleMetadata = new
    {
        title = "Bản tin buổi sáng",
        groupId = "11111111-1111-1111-1111-111111111111",
        categoryId = "22222222-2222-2222-2222-222222222222",
        description = "Phóng sự thời sự",
        author = "Nguyễn Văn A",
        editor = "Trần B",
        source = "TTXVN",
        languageId = "44444444-4444-4444-4444-444444444401",
        airAt = "2026-07-08T06:00:00+07:00",
        keywords = new[] { "thời sự", "sáng" },
    };

    private static async Task<Guid> CreateFolderAsync(HttpClient client, string name)
    {
        var response = await client.PostAsJsonAsync("/api/folders", new { name });
        response.EnsureSuccessStatusCode();
        return Guid.Parse((await response.Content.ReadFromJsonAsync<Dictionary<string, object>>())!["id"].ToString()!);
    }

    private static async Task<Guid> CreateFileAsync(HttpClient client, Guid folderId, string name)
    {
        var response = await client.PostAsJsonAsync($"/api/folders/{folderId}/files", new { name });
        response.EnsureSuccessStatusCode();
        return Guid.Parse((await response.Content.ReadFromJsonAsync<Dictionary<string, object>>())!["id"].ToString()!);
    }

    private static async Task<string> ProblemCodeAsync(HttpResponseMessage response)
        => (await response.Content.ReadFromJsonAsync<Dictionary<string, object>>())!["code"].ToString()!;

    private static async Task<JsonElement> ReadJsonAsync(HttpResponseMessage response)
        => JsonDocument.Parse(await response.Content.ReadAsStringAsync()).RootElement;

    [Fact]
    public async Task Metadata_save_round_trips_every_field_on_get_and_browse()
    {
        var client = await factory.CreateAuthenticatedClientAsync();
        var folderId = await CreateFolderAsync(client, "Kho A");
        var fileId = await CreateFileAsync(client, folderId, "Bản tin.wav");

        var patch = await client.PatchAsJsonAsync($"/api/files/{fileId}/metadata", SampleMetadata);

        patch.StatusCode.Should().Be(HttpStatusCode.OK);
        var body = await ReadJsonAsync(patch);
        body.GetProperty("title").GetString().Should().Be("Bản tin buổi sáng");
        body.GetProperty("description").GetString().Should().Be("Phóng sự thời sự");
        body.GetProperty("author").GetString().Should().Be("Nguyễn Văn A");
        body.GetProperty("editor").GetString().Should().Be("Trần B");
        body.GetProperty("source").GetString().Should().Be("TTXVN");
        body.GetProperty("languageId").GetGuid().Should().Be(Guid.Parse("44444444-4444-4444-4444-444444444401"));
        body.GetProperty("airAt").GetDateTimeOffset().Should().Be(
            new DateTimeOffset(2026, 7, 8, 6, 0, 0, TimeSpan.FromHours(7)));
        body.GetProperty("keywords").EnumerateArray().Select(k => k.GetString())
            .Should().BeEquivalentTo("thời sự", "sáng");
        body.GetProperty("name").GetString().Should().Be("Bản tin.wav", "the name is not edited here");

        // Single-entry GET carries the saved record (session persistence).
        var get = await ReadJsonAsync(await client.GetAsync($"/api/files/{fileId}"));
        get.GetProperty("description").GetString().Should().Be("Phóng sự thời sự");
        get.GetProperty("keywords").GetArrayLength().Should().Be(2);

        // Browse rows carry the AM fields too (one shared shape, FR-003).
        var contents = await ReadJsonAsync(await client.GetAsync($"/api/folders/{folderId}/contents"));
        var row = contents.GetProperty("files").EnumerateArray().Single();
        row.GetProperty("author").GetString().Should().Be("Nguyễn Văn A");
        row.GetProperty("keywords").EnumerateArray().Select(k => k.GetString())
            .Should().BeEquivalentTo("thời sự", "sáng");
    }

    [Fact]
    public async Task Over_length_field_is_rejected_field_specifically_and_nothing_is_stored()
    {
        var client = await factory.CreateAuthenticatedClientAsync();
        var folderId = await CreateFolderAsync(client, "Kho A");
        var fileId = await CreateFileAsync(client, folderId, "long.wav");

        var patch = await client.PatchAsJsonAsync($"/api/files/{fileId}/metadata", new
        {
            groupId = "11111111-1111-1111-1111-111111111111",
            categoryId = "22222222-2222-2222-2222-222222222222",
            description = new string('x', 2001),
        });

        patch.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        (await ProblemCodeAsync(patch)).Should().Be("catalog.file.invalid_metadata");
        var get = await ReadJsonAsync(await client.GetAsync($"/api/files/{fileId}"));
        get.GetProperty("description").ValueKind.Should().Be(JsonValueKind.Null);
    }

    [Fact]
    public async Task Duplicate_keywords_in_one_save_are_rejected()
    {
        var client = await factory.CreateAuthenticatedClientAsync();
        var folderId = await CreateFolderAsync(client, "Kho A");
        var fileId = await CreateFileAsync(client, folderId, "tags.wav");

        var patch = await client.PatchAsJsonAsync($"/api/files/{fileId}/metadata", new
        {
            groupId = "11111111-1111-1111-1111-111111111111",
            categoryId = "22222222-2222-2222-2222-222222222222",
            keywords = new[] { "thời sự", "Thời Sự" },
        });

        patch.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        (await ProblemCodeAsync(patch)).Should().Be("catalog.file.invalid_metadata");
    }

    [Fact]
    public async Task Unknown_language_reference_is_rejected()
    {
        var client = await factory.CreateAuthenticatedClientAsync();
        var folderId = await CreateFolderAsync(client, "Kho A");
        var fileId = await CreateFileAsync(client, folderId, "lang.wav");

        var patch = await client.PatchAsJsonAsync($"/api/files/{fileId}/metadata", new
        {
            groupId = "11111111-1111-1111-1111-111111111111",
            categoryId = "22222222-2222-2222-2222-222222222222",
            languageId = Guid.NewGuid(),
        });

        patch.StatusCode.Should().Be(HttpStatusCode.UnprocessableEntity);
        (await ProblemCodeAsync(patch)).Should().Be("catalog.reference.unknown");
    }

    [Fact]
    public async Task Trashed_file_metadata_is_immutable()
    {
        var client = await factory.CreateAuthenticatedClientAsync();
        var folderId = await CreateFolderAsync(client, "Kho A");
        var fileId = await CreateFileAsync(client, folderId, "gone.wav");
        (await client.DeleteAsync($"/api/files/{fileId}")).EnsureSuccessStatusCode();

        var patch = await client.PatchAsJsonAsync($"/api/files/{fileId}/metadata", SampleMetadata);

        patch.StatusCode.Should().Be(HttpStatusCode.Conflict);
        (await ProblemCodeAsync(patch)).Should().Be("catalog.file.trashed");
    }

    [Fact]
    public async Task Save_without_the_write_right_is_denied_and_invisible_targets_read_not_found()
    {
        var client = await factory.CreateAuthenticatedClientAsync();
        var (_, readOnlyFileId) = await SeedForeignFolderWithFileAsync(browse: true, read: true, write: false, delete: false);
        var (_, invisibleFileId) = await SeedForeignFolderWithFileAsync(browse: false, read: false, write: false, delete: false, fileName: "Hidden");

        var denied = await client.PatchAsJsonAsync($"/api/files/{readOnlyFileId}/metadata", SampleMetadata);
        denied.StatusCode.Should().Be(HttpStatusCode.Forbidden);
        (await ProblemCodeAsync(denied)).Should().Be("catalog.access.denied");

        var invisible = await client.PatchAsJsonAsync($"/api/files/{invisibleFileId}/metadata", SampleMetadata);
        invisible.StatusCode.Should().Be(HttpStatusCode.NotFound);
        (await ProblemCodeAsync(invisible)).Should().Be("catalog.file.not_found");
    }

    [Fact]
    public async Task Languages_endpoint_lists_the_seeded_pick_list()
    {
        var client = await factory.CreateAuthenticatedClientAsync();

        var response = await client.GetAsync("/api/languages");

        response.StatusCode.Should().Be(HttpStatusCode.OK);
        var languages = await ReadJsonAsync(response);
        languages.GetArrayLength().Should().Be(2);
        languages.EnumerateArray().Select(l => l.GetProperty("code").GetString())
            .Should().BeEquivalentTo("en", "vi");
        languages.EnumerateArray().Single(l => l.GetProperty("code").GetString() == "vi")
            .GetProperty("name").GetString().Should().Be("Tiếng Việt");
    }

    [Fact]
    public async Task Metadata_surface_is_hidden_while_the_Metadata_flag_is_off()
    {
        using var flagOff = factory.WithWebHostBuilder(builder =>
            builder.ConfigureAppConfiguration((_, cfg) => cfg.AddInMemoryCollection(
                new Dictionary<string, string?> { ["FeatureManagement:Metadata"] = "false" })));
        var client = flagOff.CreateClient();
        var login = await client.PostAsJsonAsync("/api/auth/login",
            new { username = CatalogApiFactory.Username, password = CatalogApiFactory.Password });
        login.EnsureSuccessStatusCode();
        var folderId = await CreateFolderAsync(client, "Kho A");
        var fileId = await CreateFileAsync(client, folderId, "flag.wav");

        (await client.PatchAsJsonAsync($"/api/files/{fileId}/metadata", SampleMetadata))
            .StatusCode.Should().Be(HttpStatusCode.NotFound);
        (await client.GetAsync("/api/languages")).StatusCode.Should().Be(HttpStatusCode.NotFound);
        (await client.GetAsync($"/api/files/{fileId}/history")).StatusCode.Should().Be(HttpStatusCode.NotFound);
    }

    // --- T028 (US3): the history read contract ---

    [Fact]
    public async Task History_reads_newest_first_with_resolved_actor_names()
    {
        var client = await factory.CreateAuthenticatedClientAsync();
        var folderId = await CreateFolderAsync(client, "Kho A");
        var fileId = await CreateFileAsync(client, folderId, "trail.wav");
        (await client.PatchAsJsonAsync($"/api/files/{fileId}/metadata", SampleMetadata)).EnsureSuccessStatusCode();

        var response = await client.GetAsync($"/api/files/{fileId}/history");

        response.StatusCode.Should().Be(HttpStatusCode.OK);
        var history = await ReadJsonAsync(response);
        history.GetArrayLength().Should().Be(2);
        history[0].GetProperty("kind").GetString().Should().Be("metadataEdited");
        history[1].GetProperty("kind").GetString().Should().Be("created");
        history[0].GetProperty("actorName").GetString().Should().Be(CatalogApiFactory.Username);
        history[0].GetProperty("occurredAt").GetDateTimeOffset()
            .Should().BeOnOrAfter(history[1].GetProperty("occurredAt").GetDateTimeOffset());
    }

    [Fact]
    public async Task History_of_a_trashed_file_stays_readable_to_whoever_may_see_it_in_the_trash()
    {
        var client = await factory.CreateAuthenticatedClientAsync();
        var folderId = await CreateFolderAsync(client, "Kho A");
        var fileId = await CreateFileAsync(client, folderId, "trashed-trail.wav");
        (await client.DeleteAsync($"/api/files/{fileId}")).EnsureSuccessStatusCode();

        var response = await client.GetAsync($"/api/files/{fileId}/history");

        response.StatusCode.Should().Be(HttpStatusCode.OK);
        var history = await ReadJsonAsync(response);
        history.EnumerateArray().Select(e => e.GetProperty("kind").GetString())
            .Should().ContainInOrder("trashed", "created");
    }

    [Fact]
    public async Task History_requires_the_read_right_and_hides_invisible_files()
    {
        var client = await factory.CreateAuthenticatedClientAsync();
        var (_, browseOnlyFileId) = await SeedForeignFolderWithFileAsync(browse: true, read: false, write: false, delete: false, fileName: "BrowseOnly");
        var (_, invisibleFileId) = await SeedForeignFolderWithFileAsync(browse: false, read: false, write: false, delete: false, fileName: "Hidden");

        // Browse without read: the row is listable but its history (like its details) is not.
        (await client.GetAsync($"/api/files/{browseOnlyFileId}/history"))
            .StatusCode.Should().Be(HttpStatusCode.NotFound);
        (await client.GetAsync($"/api/files/{invisibleFileId}/history"))
            .StatusCode.Should().Be(HttpStatusCode.NotFound);
        (await client.GetAsync($"/api/files/{Guid.NewGuid()}/history"))
            .StatusCode.Should().Be(HttpStatusCode.NotFound);
    }

    // --- seeding helper (mirrors TrashRestoreTests / MediaPermissionMatrixTests) ---

    private async Task<(Guid FolderId, Guid FileId)> SeedForeignFolderWithFileAsync(
        bool browse, bool read, bool write, bool delete, string fileName = "Theirs")
    {
        var ownerId = Guid.NewGuid();
        var folderId = Guid.NewGuid();
        var fileId = Guid.NewGuid();
        // A non-member has NO grant row (an all-false grant is domain-invalid).
        var grantSql = browse || read || write || delete
            ? "INSERT INTO catalog.folder_access_grants (folder_id, group_id, can_browse, can_read, can_write, can_delete) " +
              $"VALUES ('{folderId}', '{SeedIds.DefaultGroup.Value}', " +
              $"{browse.ToString().ToLowerInvariant()}, {read.ToString().ToLowerInvariant()}, " +
              $"{write.ToString().ToLowerInvariant()}, {delete.ToString().ToLowerInvariant()});"
            : string.Empty;
        await using var conn = new NpgsqlConnection(factory.ConnectionString);
        await conn.OpenAsync();
        await using var cmd = new NpgsqlCommand(
            $"""
            INSERT INTO identity.users (id, username, primary_group_id)
                VALUES ('{ownerId}', 'user-{ownerId:N}', '{SeedIds.DefaultGroup.Value}');
            INSERT INTO catalog.folders (id, name, name_key, parent_id, owner_id, is_personal, depth)
                VALUES ('{folderId}', 'Foreign', 'foreign-{folderId:N}', NULL, '{ownerId}', false, 1);
            INSERT INTO catalog.files (id, folder_id, name, name_key, title, owner_id, group_id, category_id, status_id, is_deleted)
                VALUES ('{fileId}', '{folderId}', '{fileName}', '{fileName.ToLowerInvariant()}', NULL, '{ownerId}',
                        '{SeedIds.DefaultGroup.Value}', '{SeedIds.UncategorizedCategory.Value}',
                        '{SeedIds.StatusNew.Value}', false);
            {grantSql}
            """, conn);
        await cmd.ExecuteNonQueryAsync();
        return (folderId, fileId);
    }
}
