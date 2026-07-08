using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using FluentAssertions;
using Npgsql;
using Xunit;

namespace AudioMam.Tests.Catalog;

/// <summary>
/// Sprint 11 US3 contract tests (feature 018 FR-007..FR-013): the recording matrix — every
/// mutating operation appends exactly its kind, in the same transaction, with the data-model §5
/// detail shape; no-ops and failed saves append nothing; copies start fresh; history survives
/// trash → restore; a hard folder-cascade purges it; concurrency last-write-wins keeps both
/// audit entries. Written RED before recording exists (Principle VIII).
/// </summary>
[Collection(CatalogDbCollection.Name)]
public sealed class HistoryRecordingTests(CatalogApiFactory factory) : IAsyncLifetime
{
    Task IAsyncLifetime.InitializeAsync() => factory.ResetAsync();

    Task IAsyncLifetime.DisposeAsync() => Task.CompletedTask;

    private static readonly Guid GroupId = Guid.Parse("11111111-1111-1111-1111-111111111111");
    private static readonly Guid CategoryId = Guid.Parse("22222222-2222-2222-2222-222222222222");
    private static readonly Guid StatusReady = Guid.Parse("33333333-3333-3333-3333-333333333302");

    private sealed record HistoryEntry(
        Guid Id, string Kind, Guid ActorId, string ActorName, DateTimeOffset OccurredAt, JsonElement Detail);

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

    private static async Task<List<HistoryEntry>> HistoryAsync(HttpClient client, Guid fileId)
    {
        var response = await client.GetAsync($"/api/files/{fileId}/history");
        response.EnsureSuccessStatusCode();
        return (await response.Content.ReadFromJsonAsync<List<HistoryEntry>>())!;
    }

    private static object Metadata(string? title = null, string? description = null) => new
    {
        title,
        groupId = GroupId,
        categoryId = CategoryId,
        description,
    };

    [Fact]
    public async Task Every_operation_appends_exactly_its_kind_and_the_trail_survives_trash_and_restore()
    {
        var client = await factory.CreateAuthenticatedClientAsync();
        var folderA = await CreateFolderAsync(client, "Kho A");
        var folderB = await CreateFolderAsync(client, "Bản tin");
        var fileId = await CreateFileAsync(client, folderA, "Bản tin.wav");

        // metadata save → metadataEdited with previous/new values
        (await client.PatchAsJsonAsync($"/api/files/{fileId}/metadata",
            Metadata(title: "Tiêu đề mới", description: "Phóng sự"))).EnsureSuccessStatusCode();
        // status change → statusChanged
        (await client.PostAsJsonAsync($"/api/files/{fileId}/status", new { statusId = StatusReady }))
            .EnsureSuccessStatusCode();
        // rename → renamed
        (await client.PatchAsJsonAsync($"/api/files/{fileId}", new { name = "Đổi tên.wav" }))
            .EnsureSuccessStatusCode();
        // move → moved (status untouched — migration is Sprint 12)
        (await client.PostAsJsonAsync($"/api/files/{fileId}/move", new { targetFolderId = folderB }))
            .EnsureSuccessStatusCode();
        // trash + restore → trashed, restored (history survives the round trip)
        (await client.DeleteAsync($"/api/files/{fileId}")).EnsureSuccessStatusCode();
        (await client.PostAsync($"/api/files/{fileId}/restore", null)).EnsureSuccessStatusCode();

        var history = await HistoryAsync(client, fileId);

        history.Select(e => e.Kind).Should().ContainInOrder(
            "restored", "trashed", "moved", "renamed", "statusChanged", "metadataEdited", "created");
        history.Should().HaveCount(7);
        history.Should().OnlyContain(e => e.ActorName == CatalogApiFactory.Username);
        history.Select(e => e.OccurredAt).Should().BeInDescendingOrder();

        var edited = history.Single(e => e.Kind == "metadataEdited");
        var changes = edited.Detail.GetProperty("changes").EnumerateArray().ToList();
        changes.Select(c => c.GetProperty("field").GetString())
            .Should().BeEquivalentTo("title", "description");
        var title = changes.Single(c => c.GetProperty("field").GetString() == "title");
        title.GetProperty("previous").ValueKind.Should().Be(JsonValueKind.Null);
        title.GetProperty("new").GetString().Should().Be("Tiêu đề mới");

        var status = history.Single(e => e.Kind == "statusChanged");
        status.Detail.GetProperty("newStatusId").GetGuid().Should().Be(StatusReady);

        var renamed = history.Single(e => e.Kind == "renamed");
        renamed.Detail.GetProperty("previous").GetString().Should().Be("Bản tin.wav");
        renamed.Detail.GetProperty("new").GetString().Should().Be("Đổi tên.wav");

        // Moved detail carries id + NAME SNAPSHOTS (a later folder rename never rewrites it).
        var moved = history.Single(e => e.Kind == "moved");
        moved.Detail.GetProperty("fromFolderId").GetGuid().Should().Be(folderA);
        moved.Detail.GetProperty("toFolderId").GetGuid().Should().Be(folderB);
        moved.Detail.GetProperty("fromFolderName").GetString().Should().Be("Kho A");
        moved.Detail.GetProperty("toFolderName").GetString().Should().Be("Bản tin");

        // The move changed no status: exactly one statusChanged entry exists.
        history.Count(e => e.Kind == "statusChanged").Should().Be(1);
    }

    [Fact]
    public async Task No_ops_and_failed_saves_append_nothing()
    {
        var client = await factory.CreateAuthenticatedClientAsync();
        var folderId = await CreateFolderAsync(client, "Kho A");
        var fileId = await CreateFileAsync(client, folderId, "quiet.wav");

        // Identical metadata save (all defaults unchanged) → no entry.
        (await client.PatchAsJsonAsync($"/api/files/{fileId}/metadata", Metadata()))
            .EnsureSuccessStatusCode();
        // Same-status change → no entry.
        var current = JsonDocument.Parse(await client.GetStringAsync($"/api/files/{fileId}"))
            .RootElement.GetProperty("statusId").GetGuid();
        (await client.PostAsJsonAsync($"/api/files/{fileId}/status", new { statusId = current }))
            .EnsureSuccessStatusCode();
        // Failed save (over-length) → refused, no entry.
        (await client.PatchAsJsonAsync($"/api/files/{fileId}/metadata",
            Metadata(description: new string('x', 2001)))).StatusCode.Should().Be(HttpStatusCode.BadRequest);

        var history = await HistoryAsync(client, fileId);

        history.Select(e => e.Kind).Should().BeEquivalentTo(["created"]);
    }

    [Fact]
    public async Task A_copy_starts_its_own_history_and_records_its_source()
    {
        var client = await factory.CreateAuthenticatedClientAsync();
        var folderId = await CreateFolderAsync(client, "Kho A");
        var sourceId = await CreateFileAsync(client, folderId, "gốc.wav");
        (await client.PatchAsJsonAsync($"/api/files/{sourceId}/metadata", Metadata(title: "Nguồn")))
            .EnsureSuccessStatusCode();

        var copyResponse = await client.PostAsJsonAsync($"/api/files/{sourceId}/copy",
            new { targetFolderId = folderId, mode = "metadataOnly" });
        copyResponse.EnsureSuccessStatusCode();
        var copyId = JsonDocument.Parse(await copyResponse.Content.ReadAsStringAsync())
            .RootElement.GetProperty("id").GetGuid();

        var history = await HistoryAsync(client, copyId);

        // Only its own creation — nothing inherited from the source (FR-012).
        var entry = history.Should().ContainSingle().Subject;
        entry.Kind.Should().Be("created");
        entry.Detail.GetProperty("copiedFromFileId").GetGuid().Should().Be(sourceId);
    }

    [Fact]
    public async Task Two_successive_saves_from_different_snapshots_both_audit_and_last_write_wins()
    {
        var client = await factory.CreateAuthenticatedClientAsync();
        var folderId = await CreateFolderAsync(client, "Kho A");
        var fileId = await CreateFileAsync(client, folderId, "race.wav");

        // Writer A saves; writer B saves from a STALE snapshot (still thinks title is empty).
        (await client.PatchAsJsonAsync($"/api/files/{fileId}/metadata", Metadata(title: "Của A")))
            .EnsureSuccessStatusCode();
        (await client.PatchAsJsonAsync($"/api/files/{fileId}/metadata", Metadata(title: "Của B")))
            .EnsureSuccessStatusCode();

        var current = JsonDocument.Parse(await client.GetStringAsync($"/api/files/{fileId}")).RootElement;
        current.GetProperty("title").GetString().Should().Be("Của B", "last write wins");

        var history = await HistoryAsync(client, fileId);
        var edits = history.Where(e => e.Kind == "metadataEdited").ToList();
        edits.Should().HaveCount(2, "both writers' saves are audited — nothing is lost silently");
        var second = edits[0]; // newest first
        var change = second.Detail.GetProperty("changes").EnumerateArray()
            .Single(c => c.GetProperty("field").GetString() == "title");
        change.GetProperty("previous").GetString().Should().Be("Của A");
        change.GetProperty("new").GetString().Should().Be("Của B");
    }

    [Fact]
    public async Task Hard_folder_cascade_purges_history_with_its_files()
    {
        var client = await factory.CreateAuthenticatedClientAsync();
        var folderId = await CreateFolderAsync(client, "Purged");
        var fileId = await CreateFileAsync(client, folderId, "doomed.wav");
        (await client.PatchAsJsonAsync($"/api/files/{fileId}/metadata", Metadata(title: "x")))
            .EnsureSuccessStatusCode();

        // Soft-delete keeps the rows; simulate the eventual hard purge directly and let the FK
        // cascade prove nothing dangles (ON DELETE CASCADE fires only on hard deletes).
        await using var conn = new NpgsqlConnection(factory.ConnectionString);
        await conn.OpenAsync();
        await using (var purge = new NpgsqlCommand(
            $"DELETE FROM catalog.files WHERE id = '{fileId}';", conn))
        {
            await purge.ExecuteNonQueryAsync();
        }

        await using var count = new NpgsqlCommand(
            $"SELECT COUNT(*) FROM catalog.file_history WHERE file_id = '{fileId}';", conn);
        Convert.ToInt64(await count.ExecuteScalarAsync()).Should().Be(0);
    }
}
