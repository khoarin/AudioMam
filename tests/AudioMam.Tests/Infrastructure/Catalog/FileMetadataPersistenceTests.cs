using AudioMam.Domain.Catalog;
using AudioMam.Domain.Catalog.ValueObjects;
using AudioMam.Infrastructure.Persistence;
using AudioMam.Tests.Catalog;
using Dapper;
using FluentAssertions;
using Microsoft.Extensions.Configuration;
using Npgsql;
using Xunit;

namespace AudioMam.Tests.Infrastructure.Catalog;

/// <summary>
/// Sprint 11 T008 — FileEntryRepository.UpdateMetadataAsync against real PostgreSQL (V7 AM
/// columns + <c>catalog.file_keywords</c>): full-fidelity round-trip incl. Vietnamese, atomic
/// keyword-set replacement, and the duplicate-key PK backstop. Written first (Principle VIII).
/// </summary>
[Collection(CatalogDbCollection.Name)]
public sealed class FileMetadataPersistenceTests(CatalogApiFactory factory) : IAsyncLifetime
{
    public Task InitializeAsync() => factory.ResetAsync();

    public Task DisposeAsync() => Task.CompletedTask;

    private CatalogSession NewSession() => new(new ConfigurationBuilder()
        .AddInMemoryCollection(new Dictionary<string, string?>
        {
            ["ConnectionStrings:Catalog"] = factory.ConnectionString,
        }).Build());

    private static async Task<FolderId> SeedFolderAsync(CatalogSession session)
    {
        var id = Guid.NewGuid();
        var tx = await session.BeginTransactionAsync(CancellationToken.None);
        await tx.Connection!.ExecuteAsync(
            "INSERT INTO catalog.folders (id, name, name_key, parent_id, owner_id, depth) " +
            "VALUES (@id, @name, @name, NULL, @owner, 1)",
            new { id, name = $"folder-{id:N}", owner = SeedIds.AdminUser.Value }, tx);
        return new FolderId(id);
    }

    private static async Task<FileEntry> SeedFileAsync(CatalogSession session, FolderId folder, string name)
    {
        var entry = FileEntry.Create(
            folder, FileName.Create(name), SeedIds.AdminUser, null,
            SeedIds.DefaultGroup, SeedIds.UncategorizedCategory, SeedIds.StatusNew);
        await new FileEntryRepository(session).AddAsync(entry, CancellationToken.None);
        return entry;
    }

    private static void ApplySampleMetadata(FileEntry entry) => entry.UpdateMetadata(
        FileTitle.Create("Bản tin buổi sáng"), SeedIds.DefaultGroup, SeedIds.UncategorizedCategory,
        MetadataText.Create("Phóng sự thời sự", "Description", MetadataText.DescriptionMaxLength),
        MetadataText.Create("Nguyễn Văn A", "Author", MetadataText.ShortMaxLength),
        MetadataText.Create("Trần B", "Editor", MetadataText.ShortMaxLength),
        MetadataText.Create("TTXVN", "Source", MetadataText.ShortMaxLength),
        SeedIds.LanguageVietnamese,
        AirTime.Create(new DateTimeOffset(2026, 7, 8, 6, 0, 0, TimeSpan.FromHours(7))),
        [Keyword.Create("thời sự"), Keyword.Create("sáng")]);

    [Fact]
    public async Task UpdateMetadataAsync_round_trips_every_AM_field_including_Vietnamese()
    {
        await using var session = NewSession();
        var folder = await SeedFolderAsync(session);
        var file = await SeedFileAsync(session, folder, "Bản tin.wav");
        ApplySampleMetadata(file);

        await new FileEntryRepository(session).UpdateMetadataAsync(file, CancellationToken.None);
        await session.CommitAsync(CancellationToken.None);

        await using var read = NewSession();
        var loaded = await new FileEntryRepository(read).GetAsync(file.Id, CancellationToken.None);

        loaded!.Title!.Value.Should().Be("Bản tin buổi sáng");
        loaded.Description!.Value.Should().Be("Phóng sự thời sự");
        loaded.Author!.Value.Should().Be("Nguyễn Văn A");
        loaded.Editor!.Value.Should().Be("Trần B");
        loaded.Source!.Value.Should().Be("TTXVN");
        loaded.LanguageId.Should().Be(SeedIds.LanguageVietnamese);
        loaded.AirAt!.Value.Value.Should().Be(new DateTimeOffset(2026, 7, 7, 23, 0, 0, TimeSpan.Zero));
        loaded.Keywords.Select(k => k.Value).Should().BeEquivalentTo("thời sự", "sáng");
    }

    [Fact]
    public async Task UpdateMetadataAsync_replaces_the_keyword_set_atomically()
    {
        await using var session = NewSession();
        var folder = await SeedFolderAsync(session);
        var file = await SeedFileAsync(session, folder, "tags.wav");
        ApplySampleMetadata(file);
        var repo = new FileEntryRepository(session);
        await repo.UpdateMetadataAsync(file, CancellationToken.None);
        await session.CommitAsync(CancellationToken.None);

        await using var second = NewSession();
        var reloadRepo = new FileEntryRepository(second);
        var reloaded = await reloadRepo.GetAsync(file.Id, CancellationToken.None);
        reloaded!.UpdateMetadata(
            reloaded.Title, reloaded.GroupId, reloaded.CategoryId, reloaded.Description,
            reloaded.Author, reloaded.Editor, reloaded.Source, reloaded.LanguageId, reloaded.AirAt,
            [Keyword.Create("chính trị")]);
        await reloadRepo.UpdateMetadataAsync(reloaded, CancellationToken.None);
        await second.CommitAsync(CancellationToken.None);

        await using var verify = NewSession();
        var final = await new FileEntryRepository(verify).GetAsync(file.Id, CancellationToken.None);
        final!.Keywords.Select(k => k.Value).Should().BeEquivalentTo("chính trị");
    }

    [Fact]
    public async Task Keyword_primary_key_refuses_duplicate_normalized_keys()
    {
        await using var session = NewSession();
        var folder = await SeedFolderAsync(session);
        var file = await SeedFileAsync(session, folder, "dup.wav");
        await session.CommitAsync(CancellationToken.None);

        // The domain refuses duplicates before persistence; the PK is the concurrency backstop —
        // prove it holds at the schema level with a raw insert pair on the same normalized key.
        await using var conn = new NpgsqlConnection(factory.ConnectionString);
        await conn.OpenAsync();
        await conn.ExecuteAsync(
            "INSERT INTO catalog.file_keywords (file_id, keyword, keyword_key) VALUES (@f, 'Thời Sự', 'thời sự')",
            new { f = file.Id.Value });
        var act = async () => await conn.ExecuteAsync(
            "INSERT INTO catalog.file_keywords (file_id, keyword, keyword_key) VALUES (@f, 'thời sự', 'thời sự')",
            new { f = file.Id.Value });

        await act.Should().ThrowAsync<PostgresException>()
            .Where(e => e.SqlState == PostgresErrorCodes.UniqueViolation);
    }

    [Fact]
    public async Task Browse_rows_carry_the_AM_fields()
    {
        await using var session = NewSession();
        var folder = await SeedFolderAsync(session);
        var file = await SeedFileAsync(session, folder, "browse.wav");
        ApplySampleMetadata(file);
        await new FileEntryRepository(session).UpdateMetadataAsync(file, CancellationToken.None);
        await session.CommitAsync(CancellationToken.None);

        await using var read = NewSession();
        var rows = await new FolderContentReader(read).ListFilesAsync(folder.Value, CancellationToken.None);

        var row = rows.Should().ContainSingle().Subject;
        row.Description.Should().Be("Phóng sự thời sự");
        row.Author.Should().Be("Nguyễn Văn A");
        row.LanguageId.Should().Be(SeedIds.LanguageVietnamese.Value);
        row.AirAt.Should().Be(new DateTimeOffset(2026, 7, 7, 23, 0, 0, TimeSpan.Zero));
        row.Keywords.Should().BeEquivalentTo("thời sự", "sáng");
    }
}
