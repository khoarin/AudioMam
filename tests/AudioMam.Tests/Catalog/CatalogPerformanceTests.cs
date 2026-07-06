using System.Diagnostics;
using System.Net;
using System.Net.Http.Json;
using AudioMam.Infrastructure.Persistence;
using FluentAssertions;
using Npgsql;
using Xunit;

namespace AudioMam.Tests.Catalog;

/// <summary>
/// Performance acceptance gates (SC-006/SC-007, constitution Principle V): browsing a 100-item
/// folder stays under 2 s with a ~10k-file catalog on a depth-3 tree, and 10 concurrent
/// authenticated users complete a mixed folder/file/reference workload without errors.
/// </summary>
[Collection(CatalogDbCollection.Name)]
public sealed class CatalogPerformanceTests : IAsyncLifetime
{
    private const int CatalogSize = 10_000;
    private const int HotFolderItems = 100;
    private static readonly TimeSpan BrowseBudget = TimeSpan.FromSeconds(2);

    private readonly CatalogApiFactory _factory;

    public CatalogPerformanceTests(CatalogApiFactory factory) => _factory = factory;

    Task IAsyncLifetime.InitializeAsync() => _factory.ResetAsync();

    Task IAsyncLifetime.DisposeAsync() => Task.CompletedTask;

    private sealed record FolderResponse(Guid Id);
    private sealed record ContentsResponse(List<object> Folders, List<object> Files);

    /// <summary>Seeds a depth-3 tree and ~10k files via set-based SQL (one round trip per level).</summary>
    private async Task<Guid> SeedCatalogAsync()
    {
        var root = Guid.NewGuid();
        var child = Guid.NewGuid();
        var hot = Guid.NewGuid(); // depth-3 folder holding exactly 100 files
        var owner = SeedIds.AdminUser.Value;
        var refs = $"'{owner}', '{SeedIds.DefaultGroup.Value}', '{SeedIds.UncategorizedCategory.Value}', '{SeedIds.StatusNew.Value}'";

        await using var conn = new NpgsqlConnection(_factory.ConnectionString);
        await conn.OpenAsync();
        await using var cmd = new NpgsqlCommand(
            $"""
            INSERT INTO catalog.folders (id, name, name_key, parent_id, owner_id, is_personal, depth) VALUES
                ('{root}',  'Perf root',  'perf root',  NULL,      '{owner}', false, 1),
                ('{child}', 'Perf mid',   'perf mid',   '{root}',  '{owner}', false, 2),
                ('{hot}',   'Perf hot',   'perf hot',   '{child}', '{owner}', false, 3);

            -- 100 files in the hot depth-3 folder.
            INSERT INTO catalog.files (id, folder_id, name, name_key, owner_id, group_id, category_id, status_id, is_deleted)
            SELECT gen_random_uuid(), '{hot}', 'hot ' || i, 'hot ' || i, {refs}, false
            FROM generate_series(1, {HotFolderItems}) AS i;

            -- The rest of the ~10k catalog spread over the shallower levels.
            INSERT INTO catalog.files (id, folder_id, name, name_key, owner_id, group_id, category_id, status_id, is_deleted)
            SELECT gen_random_uuid(), '{child}', 'bulk ' || i, 'bulk ' || i, {refs}, false
            FROM generate_series(1, {CatalogSize - HotFolderItems}) AS i;
            """, conn)
        { CommandTimeout = 120 };
        await cmd.ExecuteNonQueryAsync();
        return hot;
    }

    [Fact]
    public async Task Browsing_a_100_item_folder_in_a_10k_catalog_stays_under_2_seconds()
    {
        var hotFolder = await SeedCatalogAsync();
        var client = await _factory.CreateAuthenticatedClientAsync();
        // Warm-up request: JIT + connection pool, not part of the measured budget.
        (await client.GetAsync($"/api/folders/{hotFolder}/contents")).EnsureSuccessStatusCode();

        var stopwatch = Stopwatch.StartNew();
        var contents = await client.GetFromJsonAsync<ContentsResponse>($"/api/folders/{hotFolder}/contents");
        stopwatch.Stop();

        contents!.Files.Should().HaveCount(HotFolderItems);
        stopwatch.Elapsed.Should().BeLessThan(BrowseBudget,
            "SC-006: a ≤100-item folder must browse within 2 s at the ~10k-file tier");
    }

    [Fact]
    public async Task Ten_concurrent_users_complete_a_mixed_workload_without_errors()
    {
        await SeedCatalogAsync();

        var workloads = Enumerable.Range(0, 10).Select(async user =>
        {
            var client = await _factory.CreateAuthenticatedClientAsync(); // own session per user

            var created = await client.PostAsJsonAsync("/api/folders", new { name = $"User {user} folder" });
            created.StatusCode.Should().Be(HttpStatusCode.Created);
            var folder = (await created.Content.ReadFromJsonAsync<FolderResponse>())!;

            (await client.PostAsJsonAsync($"/api/folders/{folder.Id}/files", new { name = $"User {user} take" }))
                .StatusCode.Should().Be(HttpStatusCode.Created);
            (await client.GetAsync($"/api/folders/{folder.Id}/contents")).EnsureSuccessStatusCode();
            (await client.GetAsync("/api/statuses")).EnsureSuccessStatusCode();
            (await client.GetAsync("/api/categories")).EnsureSuccessStatusCode();
            (await client.GetAsync("/api/groups")).EnsureSuccessStatusCode();
        });

        await Task.WhenAll(workloads); // SC-007: no errors under 10 concurrent authenticated users
    }
}
