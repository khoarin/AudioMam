using AudioMam.Application.Catalog.Search;
using AudioMam.Infrastructure.Persistence;
using AudioMam.Tests.Catalog;
using FluentAssertions;
using Microsoft.Extensions.Configuration;
using Npgsql;
using Xunit;

namespace AudioMam.Tests.Infrastructure.Catalog;

/// <summary>
/// Sprint 14 T013 (feature 022) — the structured filters against real PostgreSQL: the duration range,
/// the user-selectable date range (import via <c>file_media.imported_at</c>, air via
/// <c>files.air_at</c>), the name filter, open-ended bounds, and media-less/air-less exclusion
/// (FR-005–FR-008). Filters-only searches (no query text) are valid. Written first (Principle VIII).
/// </summary>
[Collection(CatalogDbCollection.Name)]
public sealed class SearchFilterMatchingTests(CatalogApiFactory factory) : IAsyncLifetime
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

    private Task SeedFileAsync(Guid folderId, Guid fileId, string name, string? airAt = null) => ExecAsync(
        "INSERT INTO catalog.files (id, folder_id, name, name_key, owner_id, group_id, category_id, status_id, is_deleted, air_at) " +
        $"VALUES ('{fileId}', '{folderId}', $${name}$$, lower(normalize($${name}$$, NFC)), " +
        $"'{SeedIds.AdminUser.Value}', '{SeedIds.DefaultGroup.Value}', '{SeedIds.UncategorizedCategory.Value}', " +
        $"'{SeedIds.StatusNew.Value}', false, {(airAt is null ? "NULL" : $"'{airAt}'")});");

    private Task SeedMediaAsync(Guid fileId, long durationMs, string importedAt) => ExecAsync(
        "INSERT INTO catalog.file_media (file_id, format, duration_ms, sample_rate_hz, channels, bit_depth, size_bytes, source_file_name, imported_at, imported_by) " +
        $"VALUES ('{fileId}', 'pcm_wav', {durationMs}, 48000, 2, 16, 1000000, 'src.wav', '{importedAt}', '{SeedIds.AdminUser.Value}');");

    private static IReadOnlySet<Guid> Set(params Guid[] ids) => new HashSet<Guid>(ids);

    private async Task<IReadOnlyList<Guid>> SearchAsync(Guid folder, string query, SearchFilters filters)
    {
        await using var session = NewSession();
        var hits = await new PostgresFileSearchReader(session).SearchAsync(
            SearchQuery.Parse(query), filters, SearchSort.Relevance,
            Set(folder), Set(folder), 25, CancellationToken.None);
        return hits.Select(h => h.FileId).ToList();
    }

    [Fact]
    public async Task A_duration_lower_bound_keeps_only_long_enough_files()
    {
        var folder = Guid.NewGuid();
        var shortFile = Guid.NewGuid();
        var longFile = Guid.NewGuid();
        await SeedFolderAsync(folder);
        await SeedFileAsync(folder, shortFile, "a.wav");
        await SeedFileAsync(folder, longFile, "b.wav");
        await SeedMediaAsync(shortFile, 300_000, "2026-01-01T00:00:00Z");   // 5 min
        await SeedMediaAsync(longFile, 900_000, "2026-01-01T00:00:00Z");    // 15 min

        var filters = SearchFilters.Create(null, null, null, null, null, durationFromMs: 600_000, null);

        (await SearchAsync(folder, "", filters)).Should().ContainSingle().Which.Should().Be(longFile);
    }

    [Fact]
    public async Task An_import_date_lower_bound_keeps_only_recent_files()
    {
        var folder = Guid.NewGuid();
        var old = Guid.NewGuid();
        var recent = Guid.NewGuid();
        await SeedFolderAsync(folder);
        await SeedFileAsync(folder, old, "a.wav");
        await SeedFileAsync(folder, recent, "b.wav");
        await SeedMediaAsync(old, 100_000, "2026-01-01T00:00:00Z");
        await SeedMediaAsync(recent, 100_000, "2026-06-01T00:00:00Z");

        var filters = SearchFilters.Create(
            null, null, SearchDateField.Import,
            dateFrom: DateTimeOffset.Parse("2026-03-01T00:00:00Z"), dateTo: null, null, null);

        (await SearchAsync(folder, "", filters)).Should().ContainSingle().Which.Should().Be(recent);
    }

    [Fact]
    public async Task An_air_date_range_targets_the_air_field()
    {
        var folder = Guid.NewGuid();
        var early = Guid.NewGuid();
        var late = Guid.NewGuid();
        await SeedFolderAsync(folder);
        await SeedFileAsync(folder, early, "a.wav", airAt: "2026-01-01T00:00:00Z");
        await SeedFileAsync(folder, late, "b.wav", airAt: "2026-06-01T00:00:00Z");

        var filters = SearchFilters.Create(
            null, null, SearchDateField.Air,
            dateFrom: DateTimeOffset.Parse("2026-03-01T00:00:00Z"), dateTo: null, null, null);

        (await SearchAsync(folder, "", filters)).Should().ContainSingle().Which.Should().Be(late);
    }

    [Fact]
    public async Task A_name_filter_matches_the_file_name_diacritic_folded()
    {
        var folder = Guid.NewGuid();
        var match = Guid.NewGuid();
        var other = Guid.NewGuid();
        await SeedFolderAsync(folder);
        await SeedFileAsync(folder, match, "Thời sự 19h.wav");
        await SeedFileAsync(folder, other, "Âm nhạc.wav");

        var filters = SearchFilters.Create("thoi su", null, null, null, null, null, null);

        (await SearchAsync(folder, "", filters)).Should().ContainSingle().Which.Should().Be(match);
    }

    [Fact]
    public async Task A_file_without_media_is_excluded_from_a_duration_bounded_search()
    {
        var folder = Guid.NewGuid();
        var withMedia = Guid.NewGuid();
        var empty = Guid.NewGuid();
        await SeedFolderAsync(folder);
        await SeedFileAsync(folder, withMedia, "a.wav");
        await SeedFileAsync(folder, empty, "b.wav");   // named empty entry, no media row
        await SeedMediaAsync(withMedia, 900_000, "2026-01-01T00:00:00Z");

        var filters = SearchFilters.Create(null, null, null, null, null, durationFromMs: 1, null);

        (await SearchAsync(folder, "", filters)).Should().ContainSingle().Which.Should().Be(withMedia);
    }

    [Fact]
    public async Task A_query_and_a_filter_intersect()
    {
        var folder = Guid.NewGuid();
        var longMatch = Guid.NewGuid();
        var shortMatch = Guid.NewGuid();
        await SeedFolderAsync(folder);
        await SeedFileAsync(folder, longMatch, "bao lu dai.wav");
        await SeedFileAsync(folder, shortMatch, "bao lu ngan.wav");
        await SeedMediaAsync(longMatch, 900_000, "2026-01-01T00:00:00Z");
        await SeedMediaAsync(shortMatch, 120_000, "2026-01-01T00:00:00Z");

        var filters = SearchFilters.Create(null, null, null, null, null, durationFromMs: 600_000, null);

        // "bao AND lu" matches both by text, but the duration filter keeps only the long one.
        (await SearchAsync(folder, "bao AND lu", filters)).Should().ContainSingle().Which.Should().Be(longMatch);
    }
}
