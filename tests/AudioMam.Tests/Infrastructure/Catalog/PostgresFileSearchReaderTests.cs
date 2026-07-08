using AudioMam.Application.Catalog.Search;
using AudioMam.Infrastructure.Persistence;
using AudioMam.Tests.Catalog;
using FluentAssertions;
using Microsoft.Extensions.Configuration;
using Npgsql;
using Xunit;

namespace AudioMam.Tests.Infrastructure.Catalog;

/// <summary>
/// Sprint 13 T010 (feature 021) — PostgresFileSearchReader against real PostgreSQL (V8 projection):
/// diacritic-folded SUBSTRING matching, multi-term AND, name/title field weighting, keyword match
/// via the child table, one row per file, the limit+1 "more" probe, exclusion of soft-deleted rows,
/// and the browsable/readable folder-scope filter. Written first (Principle VIII).
/// </summary>
[Collection(CatalogDbCollection.Name)]
public sealed class PostgresFileSearchReaderTests(CatalogApiFactory factory) : IAsyncLifetime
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

    private Task SeedFolderAsync(Guid id, string name) => ExecAsync(
        $"INSERT INTO catalog.folders (id, name, name_key, parent_id, owner_id, is_personal, depth) " +
        $"VALUES ('{id}', '{name}', 'k-{id:N}', NULL, '{SeedIds.AdminUser.Value}', false, 1);");

    private Task SeedFileAsync(
        Guid folderId, Guid fileId, string name, string? title = null, string? description = null,
        bool deleted = false) => ExecAsync(
        "INSERT INTO catalog.files (id, folder_id, name, name_key, title, description, owner_id, group_id, category_id, status_id, is_deleted) " +
        $"VALUES ('{fileId}', '{folderId}', $${name}$$, lower(normalize($${name}$$, NFC)), " +
        $"{(title is null ? "NULL" : $"$${title}$$")}, {(description is null ? "NULL" : $"$${description}$$")}, " +
        $"'{SeedIds.AdminUser.Value}', '{SeedIds.DefaultGroup.Value}', '{SeedIds.UncategorizedCategory.Value}', " +
        $"'{SeedIds.StatusNew.Value}', {deleted.ToString().ToLowerInvariant()});");

    private Task SeedKeywordAsync(Guid fileId, string keyword) => ExecAsync(
        "INSERT INTO catalog.file_keywords (file_id, keyword, keyword_key) " +
        $"VALUES ('{fileId}', $${keyword}$$, lower(normalize($${keyword}$$, NFC)));");

    private static IReadOnlySet<Guid> Set(params Guid[] ids) => new HashSet<Guid>(ids);

    [Fact]
    public async Task Matches_a_substring_inside_a_word()
    {
        var folder = Guid.NewGuid();
        var file = Guid.NewGuid();
        await SeedFolderAsync(folder, "Folder");
        await SeedFileAsync(folder, file, "programme.wav", title: "The Programme");

        await using var session = NewSession();
        var hits = await new PostgresFileSearchReader(session)
            .SearchAsync(SearchQuery.Parse("gram"), SearchFilters.None, SearchSort.Relevance, Set(folder), Set(folder), 25, CancellationToken.None);

        hits.Should().ContainSingle().Which.FileId.Should().Be(file);
    }

    [Fact]
    public async Task Requires_every_term_to_match_somewhere()
    {
        var folder = Guid.NewGuid();
        var both = Guid.NewGuid();
        var one = Guid.NewGuid();
        await SeedFolderAsync(folder, "Folder");
        await SeedFileAsync(folder, both, "morning news.wav", title: "Morning News");
        await SeedFileAsync(folder, one, "morning show.wav", title: "Morning Show");

        await using var session = NewSession();
        var hits = await new PostgresFileSearchReader(session)
            .SearchAsync(SearchQuery.Parse("morning news"), SearchFilters.None, SearchSort.Relevance, Set(folder), Set(folder), 25, CancellationToken.None);

        hits.Should().ContainSingle().Which.FileId.Should().Be(both);
    }

    [Fact]
    public async Task Ranks_a_name_or_title_match_above_a_body_only_match()
    {
        var folder = Guid.NewGuid();
        var titleHit = Guid.NewGuid();
        var bodyHit = Guid.NewGuid();
        await SeedFolderAsync(folder, "Folder");
        await SeedFileAsync(folder, bodyHit, "a.wav", title: "Something", description: "about weather");
        await SeedFileAsync(folder, titleHit, "b.wav", title: "Weather report");

        await using var session = NewSession();
        var hits = await new PostgresFileSearchReader(session)
            .SearchAsync(SearchQuery.Parse("weather"), SearchFilters.None, SearchSort.Relevance, Set(folder), Set(folder), 25, CancellationToken.None);

        hits.Should().HaveCount(2);
        hits[0].FileId.Should().Be(titleHit, "a title match outranks a description-only match");
    }

    [Fact]
    public async Task Matches_a_keyword_and_returns_one_row_per_file()
    {
        var folder = Guid.NewGuid();
        var file = Guid.NewGuid();
        await SeedFolderAsync(folder, "Folder");
        await SeedFileAsync(folder, file, "weather.wav", title: "Weather");
        await SeedKeywordAsync(file, "weather"); // same term in name, title AND keyword

        await using var session = NewSession();
        var hits = await new PostgresFileSearchReader(session)
            .SearchAsync(SearchQuery.Parse("weather"), SearchFilters.None, SearchSort.Relevance, Set(folder), Set(folder), 25, CancellationToken.None);

        hits.Should().ContainSingle(); // never duplicated across fields
    }

    [Fact]
    public async Task Fetches_one_more_than_the_limit_to_detect_more()
    {
        var folder = Guid.NewGuid();
        await SeedFolderAsync(folder, "Folder");
        for (var i = 0; i < 30; i++)
            await SeedFileAsync(folder, Guid.NewGuid(), $"news-{i}.wav", title: "News item");

        await using var session = NewSession();
        var hits = await new PostgresFileSearchReader(session)
            .SearchAsync(SearchQuery.Parse("news"), SearchFilters.None, SearchSort.Relevance, Set(folder), Set(folder), 25, CancellationToken.None);

        hits.Should().HaveCount(26, "the reader fetches limit + 1 so the use case can report hasMore");
    }

    [Fact]
    public async Task Excludes_soft_deleted_rows()
    {
        var folder = Guid.NewGuid();
        await SeedFolderAsync(folder, "Folder");
        await SeedFileAsync(folder, Guid.NewGuid(), "trashed.wav", title: "Weather", deleted: true);

        await using var session = NewSession();
        var hits = await new PostgresFileSearchReader(session)
            .SearchAsync(SearchQuery.Parse("weather"), SearchFilters.None, SearchSort.Relevance, Set(folder), Set(folder), 25, CancellationToken.None);

        hits.Should().BeEmpty();
    }

    [Fact]
    public async Task Returns_only_files_in_the_browsable_scope()
    {
        var visible = Guid.NewGuid();
        var hidden = Guid.NewGuid();
        await SeedFolderAsync(visible, "Visible");
        await SeedFolderAsync(hidden, "Hidden");
        var inVisible = Guid.NewGuid();
        await SeedFileAsync(visible, inVisible, "v.wav", title: "Weather");
        await SeedFileAsync(hidden, Guid.NewGuid(), "h.wav", title: "Weather");

        await using var session = NewSession();
        var hits = await new PostgresFileSearchReader(session)
            .SearchAsync(SearchQuery.Parse("weather"), SearchFilters.None, SearchSort.Relevance, Set(visible), Set(visible), 25, CancellationToken.None);

        hits.Should().ContainSingle().Which.FileId.Should().Be(inVisible);
    }

    [Fact]
    public async Task Withholds_the_title_and_body_matches_for_browse_only_folders()
    {
        var folder = Guid.NewGuid();
        var nameMatch = Guid.NewGuid();
        var bodyOnly = Guid.NewGuid();
        await SeedFolderAsync(folder, "Folder");
        await SeedFileAsync(folder, nameMatch, "weather-report.wav", title: "Bản tin");
        await SeedFileAsync(folder, bodyOnly, "x.wav", title: "Something", description: "the weather today");

        await using var session = NewSession();
        // Browsable but NOT readable: only the name match surfaces, and its title is withheld.
        var hits = await new PostgresFileSearchReader(session)
            .SearchAsync(SearchQuery.Parse("weather"), SearchFilters.None, SearchSort.Relevance, Set(folder), Set(), 25, CancellationToken.None);

        hits.Should().ContainSingle().Which.FileId.Should().Be(nameMatch);
        hits[0].Title.Should().BeNull();
        hits[0].DetailPermitted.Should().BeFalse();
    }
}
