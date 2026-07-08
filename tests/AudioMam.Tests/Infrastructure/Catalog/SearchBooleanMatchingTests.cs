using AudioMam.Application.Catalog.Search;
using AudioMam.Infrastructure.Persistence;
using AudioMam.Tests.Catalog;
using FluentAssertions;
using Microsoft.Extensions.Configuration;
using Npgsql;
using Xunit;

namespace AudioMam.Tests.Infrastructure.Catalog;

/// <summary>
/// Sprint 14 T012 (feature 022) — the boolean query against real PostgreSQL (the DNF → SQL
/// translation): implicit/explicit AND, OR union, NOT exclusion, and quoted-phrase contiguity, over
/// diacritic-folded substring matching on the Vietnamese sample content (SC-001/SC-002, Principle II).
/// The sprint's headline "A AND B" test. Written first (Principle VIII).
/// </summary>
[Collection(CatalogDbCollection.Name)]
public sealed class SearchBooleanMatchingTests(CatalogApiFactory factory) : IAsyncLifetime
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

    private Task SeedFileAsync(Guid folderId, Guid fileId, string name, string? title = null) => ExecAsync(
        "INSERT INTO catalog.files (id, folder_id, name, name_key, title, owner_id, group_id, category_id, status_id, is_deleted) " +
        $"VALUES ('{fileId}', '{folderId}', $${name}$$, lower(normalize($${name}$$, NFC)), " +
        $"{(title is null ? "NULL" : $"$${title}$$")}, " +
        $"'{SeedIds.AdminUser.Value}', '{SeedIds.DefaultGroup.Value}', '{SeedIds.UncategorizedCategory.Value}', " +
        $"'{SeedIds.StatusNew.Value}', false);");

    private static IReadOnlySet<Guid> Set(params Guid[] ids) => new HashSet<Guid>(ids);

    private async Task<IReadOnlyList<Guid>> SearchAsync(Guid folder, string query)
    {
        await using var session = NewSession();
        var hits = await new PostgresFileSearchReader(session).SearchAsync(
            SearchQuery.Parse(query), SearchFilters.None, SearchSort.Relevance,
            Set(folder), Set(folder), 25, CancellationToken.None);
        return hits.Select(h => h.FileId).ToList();
    }

    [Fact]
    public async Task And_requires_both_operands_diacritic_folded()
    {
        var folder = Guid.NewGuid();
        var both = Guid.NewGuid();
        var one = Guid.NewGuid();
        await SeedFolderAsync(folder);
        await SeedFileAsync(folder, both, "b1.wav", title: "Bão và Lũ miền Trung");
        await SeedFileAsync(folder, one, "b2.wav", title: "Bão số 9");

        // Typed WITHOUT diacritics; AND requires both terms present.
        (await SearchAsync(folder, "bao AND lu")).Should().ContainSingle().Which.Should().Be(both);
    }

    [Fact]
    public async Task Or_returns_the_union()
    {
        var folder = Guid.NewGuid();
        var bao = Guid.NewGuid();
        var lu = Guid.NewGuid();
        await SeedFolderAsync(folder);
        await SeedFileAsync(folder, bao, "a.wav", title: "Bão số 9");
        await SeedFileAsync(folder, lu, "b.wav", title: "Lũ quét");

        var ids = await SearchAsync(folder, "bao OR lu");

        ids.Should().BeEquivalentTo(new[] { bao, lu });
    }

    [Fact]
    public async Task Not_excludes_its_operand()
    {
        var folder = Guid.NewGuid();
        var kept = Guid.NewGuid();
        var excluded = Guid.NewGuid();
        await SeedFolderAsync(folder);
        await SeedFileAsync(folder, kept, "a.wav", title: "Bão số 9");
        await SeedFileAsync(folder, excluded, "b.wav", title: "Bão năm 2020");

        (await SearchAsync(folder, "bao NOT 2020")).Should().ContainSingle().Which.Should().Be(kept);
    }

    [Fact]
    public async Task A_quoted_phrase_requires_contiguity()
    {
        var folder = Guid.NewGuid();
        var contiguous = Guid.NewGuid();
        var scrambled = Guid.NewGuid();
        await SeedFolderAsync(folder);
        await SeedFileAsync(folder, contiguous, "a.wav", title: "Thu âm buổi sáng");
        await SeedFileAsync(folder, scrambled, "b.wav", title: "Âm thanh sáng nay buổi trưa");

        // The phrase matches only the contiguous title; the same words unquoted (all-terms) match both.
        (await SearchAsync(folder, "\"thu am buoi\"")).Should().ContainSingle().Which.Should().Be(contiguous);
        (await SearchAsync(folder, "thu am buoi")).Should().ContainSingle().Which.Should().Be(contiguous);
    }
}
