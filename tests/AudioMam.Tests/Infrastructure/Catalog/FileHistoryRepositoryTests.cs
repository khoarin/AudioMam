using System.Text.Json;
using AudioMam.Domain.Catalog;
using AudioMam.Domain.Catalog.ValueObjects;
using AudioMam.Infrastructure.Persistence;
using AudioMam.Tests.Catalog;
using Dapper;
using FluentAssertions;
using Microsoft.Extensions.Configuration;
using Xunit;

namespace AudioMam.Tests.Infrastructure.Catalog;

/// <summary>
/// Sprint 11 T008 — FileHistoryRepository against real PostgreSQL (V7 <c>catalog.file_history</c>):
/// append/list round-trip with JSONB detail (incl. Vietnamese values), newest-first order, and
/// the V7 language seed / protected-status flag. Written first (Principle VIII).
/// </summary>
[Collection(CatalogDbCollection.Name)]
public sealed class FileHistoryRepositoryTests(CatalogApiFactory factory) : IAsyncLifetime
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

    [Fact]
    public async Task Append_and_list_round_trips_with_Vietnamese_detail_newest_first()
    {
        await using var session = NewSession();
        var folder = await SeedFolderAsync(session);
        var file = await SeedFileAsync(session, folder, "Bản tin.wav");
        var repo = new FileHistoryRepository(session);

        var t0 = new DateTimeOffset(2026, 7, 7, 8, 0, 0, TimeSpan.Zero);
        await repo.AppendAsync(FileHistoryEntry.Created(file.Id, SeedIds.AdminUser, t0), CancellationToken.None);
        await repo.AppendAsync(FileHistoryEntry.MetadataEdited(file.Id, SeedIds.AdminUser, t0.AddMinutes(1),
            [new FieldChange("title", null, "Bản tin buổi sáng")]), CancellationToken.None);
        await repo.AppendAsync(FileHistoryEntry.StatusChanged(file.Id, SeedIds.AdminUser, t0.AddMinutes(2),
            SeedIds.StatusNew, SeedIds.StatusReady), CancellationToken.None);
        await session.CommitAsync(CancellationToken.None);

        await using var read = NewSession();
        var entries = await new FileHistoryRepository(read).ListByFileAsync(file.Id, CancellationToken.None);

        entries.Should().HaveCount(3);
        entries.Select(e => e.Kind).Should().ContainInOrder(
            FileHistoryKind.StatusChanged, FileHistoryKind.MetadataEdited, FileHistoryKind.Created);
        entries.Should().OnlyContain(e => e.ActorId == SeedIds.AdminUser && e.FileId == file.Id);

        var edited = entries.Single(e => e.Kind == FileHistoryKind.MetadataEdited);
        using var detail = JsonDocument.Parse(edited.Detail);
        var change = detail.RootElement.GetProperty("changes")[0];
        change.GetProperty("field").GetString().Should().Be("title");
        change.GetProperty("previous").ValueKind.Should().Be(JsonValueKind.Null);
        change.GetProperty("new").GetString().Should().Be("Bản tin buổi sáng");

        var status = entries.Single(e => e.Kind == FileHistoryKind.StatusChanged);
        using var statusDetail = JsonDocument.Parse(status.Detail);
        statusDetail.RootElement.GetProperty("previousStatusId").GetGuid().Should().Be(SeedIds.StatusNew.Value);
        statusDetail.RootElement.GetProperty("newStatusId").GetGuid().Should().Be(SeedIds.StatusReady.Value);
    }

    [Fact]
    public async Task History_survives_soft_delete_of_its_file()
    {
        await using var session = NewSession();
        var folder = await SeedFolderAsync(session);
        var file = await SeedFileAsync(session, folder, "keep-history.wav");
        var repo = new FileHistoryRepository(session);
        await repo.AppendAsync(FileHistoryEntry.Created(
            file.Id, SeedIds.AdminUser, DateTimeOffset.UtcNow), CancellationToken.None);

        file.MarkDeleted(DateTimeOffset.UtcNow);
        await new FileEntryRepository(session).UpdateAsync(file, CancellationToken.None);
        await session.CommitAsync(CancellationToken.None);

        await using var read = NewSession();
        var entries = await new FileHistoryRepository(read).ListByFileAsync(file.Id, CancellationToken.None);
        entries.Should().ContainSingle(e => e.Kind == FileHistoryKind.Created);
    }

    [Fact]
    public async Task Languages_are_seeded_and_readable()
    {
        await using var session = NewSession();
        var reader = new LanguageReader(session);

        var languages = await reader.ListAsync(CancellationToken.None);

        languages.Should().HaveCount(2);
        languages.Should().ContainSingle(l => l.Code == "vi" && l.Name == "Tiếng Việt"
            && l.Id == SeedIds.LanguageVietnamese);
        languages.Should().ContainSingle(l => l.Code == "en" && l.Id == SeedIds.LanguageEnglish);

        (await reader.ExistsAsync(SeedIds.LanguageVietnamese, CancellationToken.None)).Should().BeTrue();
        (await reader.ExistsAsync(new LanguageId(Guid.NewGuid()), CancellationToken.None)).Should().BeFalse();
    }

    [Fact]
    public async Task Statuses_expose_the_protected_flag_with_OnAir_seeded_protected()
    {
        await using var session = NewSession();
        var reader = new ReferenceDataReader(session);

        var statuses = await reader.ListStatusesAsync(CancellationToken.None);
        statuses.Should().ContainSingle(s => s.IsProtected).Which.Id.Should().Be(SeedIds.StatusOnAir);

        var onAir = await reader.GetStatusAsync(SeedIds.StatusOnAir, CancellationToken.None);
        onAir!.IsProtected.Should().BeTrue();
        var ready = await reader.GetStatusAsync(SeedIds.StatusReady, CancellationToken.None);
        ready!.IsProtected.Should().BeFalse();
        (await reader.GetStatusAsync(new StatusId(Guid.NewGuid()), CancellationToken.None)).Should().BeNull();
    }
}
