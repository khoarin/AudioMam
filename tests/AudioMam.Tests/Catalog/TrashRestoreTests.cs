using System.Net;
using System.Net.Http.Json;
using AudioMam.Infrastructure.Persistence;
using FluentAssertions;
using Npgsql;
using Xunit;

namespace AudioMam.Tests.Catalog;

/// <summary>
/// Sprint 10 US3 contract tests (feature 017): multi-delete to a recoverable trash and restore.
/// Covers the delete-right enforcement and the visibility rule (delete right on the original
/// folder governs who sees a trashed file), plus the restore refusals — original folder deleted
/// and destination name taken. Written RED before the endpoints exist (Principle VIII).
/// </summary>
[Collection(CatalogDbCollection.Name)]
public sealed class TrashRestoreTests : IAsyncLifetime
{
    private readonly CatalogApiFactory _factory;

    public TrashRestoreTests(CatalogApiFactory factory) => _factory = factory;

    Task IAsyncLifetime.InitializeAsync() => _factory.ResetAsync();

    Task IAsyncLifetime.DisposeAsync() => Task.CompletedTask;

    private sealed record TrashEntry(
        Guid FileId, string Name, string? Title, Guid OriginalFolderId,
        string OriginalFolderName, DateTimeOffset DeletedAt, bool HasMedia);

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

    [Fact]
    public async Task Trash_removes_the_file_from_the_folder_and_lists_it_in_trash()
    {
        var client = await _factory.CreateAuthenticatedClientAsync();
        var folderId = await CreateFolderAsync(client, "Kho A");
        var fileId = await CreateFileAsync(client, folderId, "Bản tin.wav");

        (await client.DeleteAsync($"/api/files/{fileId}")).StatusCode.Should().Be(HttpStatusCode.NoContent);

        // Gone from the folder listing.
        (await client.GetStringAsync($"/api/folders/{folderId}/contents"))
            .Should().NotContain(fileId.ToString());
        // Present in the trash with its origin and deletion time.
        var trash = await client.GetFromJsonAsync<List<TrashEntry>>("/api/trash");
        trash.Should().ContainSingle(entry => entry.FileId == fileId);
        var entry = trash!.Single(candidate => candidate.FileId == fileId);
        entry.Name.Should().Be("Bản tin.wav");
        entry.OriginalFolderId.Should().Be(folderId);
        entry.OriginalFolderName.Should().Be("Kho A");
    }

    [Fact]
    public async Task Restore_returns_the_file_to_its_original_folder_intact()
    {
        var client = await _factory.CreateAuthenticatedClientAsync();
        var folderId = await CreateFolderAsync(client, "Kho A");
        var fileId = await CreateFileAsync(client, folderId, "Bản tin.wav");
        await client.DeleteAsync($"/api/files/{fileId}");

        var restore = await client.PostAsync($"/api/files/{fileId}/restore", null);

        restore.StatusCode.Should().Be(HttpStatusCode.OK);
        (await restore.Content.ReadFromJsonAsync<Dictionary<string, object>>())!["folderId"].ToString()
            .Should().Be(folderId.ToString());
        (await client.GetStringAsync($"/api/folders/{folderId}/contents")).Should().Contain(fileId.ToString());
        (await client.GetFromJsonAsync<List<TrashEntry>>("/api/trash"))!.Should().BeEmpty();
    }

    [Fact]
    public async Task Restore_is_refused_when_the_name_is_taken_again()
    {
        var client = await _factory.CreateAuthenticatedClientAsync();
        var folderId = await CreateFolderAsync(client, "Kho A");
        var fileId = await CreateFileAsync(client, folderId, "dup.wav");
        await client.DeleteAsync($"/api/files/{fileId}");
        await CreateFileAsync(client, folderId, "dup.wav"); // reuse the freed name

        var restore = await client.PostAsync($"/api/files/{fileId}/restore", null);

        restore.StatusCode.Should().Be(HttpStatusCode.Conflict);
        (await ProblemCodeAsync(restore)).Should().Be("catalog.file.duplicate_name");
    }

    [Fact]
    public async Task Restore_is_refused_when_the_original_folder_is_deleted()
    {
        var client = await _factory.CreateAuthenticatedClientAsync();
        var parent = await CreateFolderAsync(client, "Parent");
        // A child folder holds the file; deleting the parent cascade-trashes the file.
        var childResponse = await client.PostAsJsonAsync("/api/folders", new { name = "Child", parentId = parent });
        var childId = Guid.Parse((await childResponse.Content.ReadFromJsonAsync<Dictionary<string, object>>())!["id"].ToString()!);
        var fileId = await CreateFileAsync(client, childId, "orphan.wav");
        await client.DeleteAsync($"/api/folders/{parent}"); // cascade soft-deletes child + file

        // The cascade-deleted file shows in trash…
        (await client.GetFromJsonAsync<List<TrashEntry>>("/api/trash"))!
            .Should().Contain(entry => entry.FileId == fileId);
        // …but cannot be restored while its folder is gone.
        var restore = await client.PostAsync($"/api/files/{fileId}/restore", null);
        restore.StatusCode.Should().Be(HttpStatusCode.Conflict);
        (await ProblemCodeAsync(restore)).Should().Be("catalog.file.restore_folder_deleted");
    }

    [Fact]
    public async Task Delete_without_the_delete_right_is_refused()
    {
        var client = await _factory.CreateAuthenticatedClientAsync();
        var (_, foreignFileId) = await SeedForeignFolderWithFileAsync(browse: true, read: true, write: true, delete: false);

        var response = await client.DeleteAsync($"/api/files/{foreignFileId}");

        response.StatusCode.Should().Be(HttpStatusCode.Forbidden);
        (await ProblemCodeAsync(response)).Should().Be("catalog.access.denied");
    }

    [Fact]
    public async Task Trash_visibility_follows_the_delete_right_on_the_original_folder()
    {
        // A file the probe actor can DELETE (member grant incl. delete) is trashed by its owner;
        // it must appear in the probe actor's trash. A file in a folder the actor cannot delete
        // must not.
        var client = await _factory.CreateAuthenticatedClientAsync();
        var (_, visibleFileId) = await SeedForeignFolderWithFileAsync(browse: true, read: true, write: true, delete: true, fileName: "Visible");
        var (_, hiddenFileId) = await SeedForeignFolderWithFileAsync(browse: true, read: true, write: false, delete: false, fileName: "Hidden");
        await TrashDirectlyAsync(visibleFileId);
        await TrashDirectlyAsync(hiddenFileId);

        var trash = await client.GetFromJsonAsync<List<TrashEntry>>("/api/trash");

        trash!.Select(entry => entry.FileId).Should().Contain(visibleFileId);
        trash!.Select(entry => entry.FileId).Should().NotContain(hiddenFileId);
    }

    // --- seeding helpers (mirror MediaPermissionMatrixTests) ---

    private async Task<(Guid FolderId, Guid FileId)> SeedForeignFolderWithFileAsync(
        bool browse, bool read, bool write, bool delete, string fileName = "Theirs")
    {
        var ownerId = Guid.NewGuid();
        var folderId = Guid.NewGuid();
        var fileId = Guid.NewGuid();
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
            INSERT INTO catalog.folder_access_grants (folder_id, group_id, can_browse, can_read, can_write, can_delete)
                VALUES ('{folderId}', '{SeedIds.DefaultGroup.Value}',
                        {browse.ToString().ToLowerInvariant()}, {read.ToString().ToLowerInvariant()},
                        {write.ToString().ToLowerInvariant()}, {delete.ToString().ToLowerInvariant()});
            """, conn);
        await cmd.ExecuteNonQueryAsync();
        return (folderId, fileId);
    }

    private async Task TrashDirectlyAsync(Guid fileId)
    {
        await using var conn = new NpgsqlConnection(_factory.ConnectionString);
        await conn.OpenAsync();
        await using var cmd = new NpgsqlCommand(
            $"UPDATE catalog.files SET is_deleted = true, deleted_at = now() WHERE id = '{fileId}';", conn);
        await cmd.ExecuteNonQueryAsync();
    }
}
