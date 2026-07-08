using AudioMam.Application.Catalog.Search;
using AudioMam.Infrastructure.Persistence;
using AudioMam.Tests.Catalog;
using FluentAssertions;
using Microsoft.Extensions.Configuration;
using Npgsql;
using Xunit;

namespace AudioMam.Tests.Infrastructure.Catalog;

/// <summary>
/// Sprint 14 T022 (feature 022) — the result sort against real PostgreSQL: sorting by a column
/// ascending/descending overrides the relevance order, and files missing the sort value are ordered
/// last (NULLS LAST) rather than erroring (FR-011). Written first (Principle VIII).
/// </summary>
[Collection(CatalogDbCollection.Name)]
public sealed class SearchSortMatchingTests(CatalogApiFactory factory) : IAsyncLifetime
{
    public Task InitializeAsync() => factory.ResetAsync();

    public Task DisposeAsync() => Task.CompletedTask;

    private CatalogSession NewSession() => new(new ConfigurationBuilder()
        .AddInMemoryCollection(new Dictionary<string, string?>
        {
            ["ConnectionStrings:Catalog"] = factory.ConnectionString,
        }).Build());

    private async Task ExecAsync(string sql)
    {
        await using var conn = new NpgsqlConnection(factory.ConnectionString);
        await conn.OpenAsync();
        await using var cmd = new NpgsqlCommand(sql, conn);
        await cmd.ExecuteNonQueryAsync();
    }

    private Task SeedFolderAsync(Guid id) => ExecAsync(
        $"INSERT INTO catalog.folders (id, name, name_key, parent_id, owner_id, is_personal, depth) " +
        $"VALUES ('{id}', 'F', 'k-{id:N}', NULL, '{SeedIds.AdminUser.Value}', false, 1);");

    private Task SeedFileAsync(Guid folderId, Guid fileId, string name) => ExecAsync(
        "INSERT INTO catalog.files (id, folder_id, name, name_key, owner_id, group_id, category_id, status_id, is_deleted) " +
        $"VALUES ('{fileId}', '{folderId}', $${name}$$, lower(normalize($${name}$$, NFC)), " +
        $"'{SeedIds.AdminUser.Value}', '{SeedIds.DefaultGroup.Value}', '{SeedIds.UncategorizedCategory.Value}', " +
        $"'{SeedIds.StatusNew.Value}', false);");

    private Task SeedMediaAsync(Guid fileId, long durationMs) => ExecAsync(
        "INSERT INTO catalog.file_media (file_id, format, duration_ms, sample_rate_hz, channels, bit_depth, size_bytes, source_file_name, imported_at, imported_by) " +
        $"VALUES ('{fileId}', 'pcm_wav', {durationMs}, 48000, 2, 16, 1000000, 'src.wav', now(), '{SeedIds.AdminUser.Value}');");

    private static IReadOnlySet<Guid> Set(params Guid[] ids) => new HashSet<Guid>(ids);

    private async Task<IReadOnlyList<Guid>> SearchAsync(Guid folder, SearchSort sort)
    {
        await using var session = NewSession();
        var hits = await new PostgresFileSearchReader(session).SearchAsync(
            SearchQuery.Parse("clip"), SearchFilters.None, sort, Set(folder), Set(folder), 25, CancellationToken.None);
        return hits.Select(h => h.FileId).ToList();
    }

    [Fact]
    public async Task Sorts_by_duration_ascending_and_descending_with_missing_values_last()
    {
        var folder = Guid.NewGuid();
        var short_ = Guid.NewGuid();
        var long_ = Guid.NewGuid();
        var noMedia = Guid.NewGuid();
        await SeedFolderAsync(folder);
        await SeedFileAsync(folder, short_, "clip short.wav");
        await SeedFileAsync(folder, long_, "clip long.wav");
        await SeedFileAsync(folder, noMedia, "clip empty.wav");   // no media row → null duration
        await SeedMediaAsync(short_, 300_000);
        await SeedMediaAsync(long_, 900_000);

        var asc = await SearchAsync(folder, new SearchSort(SearchSortField.Duration, SearchSortDirection.Asc));
        asc.Should().Equal(short_, long_, noMedia);   // ascending, missing last

        var desc = await SearchAsync(folder, new SearchSort(SearchSortField.Duration, SearchSortDirection.Desc));
        desc.Should().Equal(long_, short_, noMedia);  // descending, missing still last
    }
}
