using AudioMam.Domain.Catalog;
using AudioMam.Domain.Catalog.ValueObjects;
using AudioMam.Domain.Identity;
using AudioMam.Infrastructure.Persistence;
using AudioMam.Tests.Catalog;
using Dapper;
using FluentAssertions;
using Microsoft.Extensions.Configuration;
using Npgsql;

namespace AudioMam.Tests.Infrastructure.Catalog;

/// <summary>
/// Sprint 9 T012 — FileMediaRepository round-trips against real PostgreSQL (Testcontainers via
/// the shared catalog-db collection), plus a probe that the V5 <c>catalog.vietnamese</c> ICU
/// collation orders Vietnamese names correctly. Written first (Principle VIII).
/// </summary>
[Collection(CatalogDbCollection.Name)]
public sealed class FileMediaRepositoryTests(CatalogApiFactory factory) : IAsyncLifetime
{
    public Task InitializeAsync() => factory.ResetAsync();

    public Task DisposeAsync() => Task.CompletedTask;

    private CatalogSession NewSession() => new(new ConfigurationBuilder()
        .AddInMemoryCollection(new Dictionary<string, string?>
        {
            ["ConnectionStrings:Catalog"] = factory.ConnectionString,
        }).Build());

    private static MediaInfo Mp2Media() => MediaInfo.Create(
        MediaFormat.Mpeg1Layer2, 5_016, 48_000, 2, bitDepth: null, bitRateKbps: 256,
        sizeBytes: 160_512, sourceFileName: "Bản tin sáng.mp2");

    private async Task<FileEntry> SeedFolderAndFileAsync(CatalogSession session, string name = "sample")
    {
        var folderId = Guid.NewGuid();
        var tx = await session.BeginTransactionAsync(CancellationToken.None);
        await tx.Connection!.ExecuteAsync(
            "INSERT INTO catalog.folders (id, name, name_key, parent_id, owner_id, depth) " +
            "VALUES (@id, @name, @name, NULL, @owner, 1)",
            new { id = folderId, name = $"folder-{folderId:N}", owner = SeedIds.AdminUser.Value }, tx);

        var entry = FileEntry.Create(
            new FolderId(folderId), FileName.Create(name), SeedIds.AdminUser, null,
            SeedIds.DefaultGroup, SeedIds.UncategorizedCategory, SeedIds.StatusNew);
        await new FileEntryRepository(session).AddAsync(entry, CancellationToken.None);
        return entry;
    }

    [Fact]
    public async Task Media_row_round_trips_with_full_fidelity()
    {
        await using var write = NewSession();
        var entry = await SeedFolderAndFileAsync(write);
        var media = Mp2Media();

        var repo = new FileMediaRepository(write);
        await repo.AddAsync(entry.Id, media, SeedIds.AdminUser, CancellationToken.None);
        await write.CommitAsync(CancellationToken.None);

        await using var read = NewSession();
        var loaded = await new FileMediaRepository(read).GetAsync(entry.Id, CancellationToken.None);

        loaded.Should().Be(media, "MediaInfo is a value object and every field must survive persistence");
    }

    [Fact]
    public async Task Absent_row_reads_back_as_null_media()
    {
        await using var write = NewSession();
        var entry = await SeedFolderAndFileAsync(write, "empty-entry");
        await write.CommitAsync(CancellationToken.None);

        await using var read = NewSession();
        var loaded = await new FileMediaRepository(read).GetAsync(entry.Id, CancellationToken.None);

        loaded.Should().BeNull("an entry without a file_media row is an empty entry (FR-004)");
    }

    [Fact]
    public async Task Pcm_media_with_bit_depth_round_trips()
    {
        await using var write = NewSession();
        var entry = await SeedFolderAndFileAsync(write, "pcm-entry");
        var media = MediaInfo.Create(
            MediaFormat.PcmWav, 5_000, 48_000, 2, bitDepth: 16, bitRateKbps: null,
            sizeBytes: 960_044, sourceFileName: "sample-pcm.wav");

        await new FileMediaRepository(write).AddAsync(entry.Id, media, SeedIds.AdminUser, CancellationToken.None);
        await write.CommitAsync(CancellationToken.None);

        await using var read = NewSession();
        (await new FileMediaRepository(read).GetAsync(entry.Id, CancellationToken.None))
            .Should().Be(media);
    }

    [Fact]
    public async Task Vietnamese_collation_orders_names_correctly()
    {
        // Migration probe (V5): the ICU 'vi' collation must sort Â before b before C —
        // the byte-wise/C order would put 'Ca nhạc' before 'bản tin' and both before 'Âm thanh'.
        await using var conn = new NpgsqlConnection(factory.ConnectionString);
        await conn.OpenAsync(CancellationToken.None);

        var ordered = (await conn.QueryAsync<string>(
            "SELECT n FROM (VALUES ('Ca nhạc'), ('Âm thanh'), ('bản tin')) AS v(n) " +
            "ORDER BY n COLLATE catalog.vietnamese")).ToList();

        ordered.Should().Equal("Âm thanh", "bản tin", "Ca nhạc");
    }
}
