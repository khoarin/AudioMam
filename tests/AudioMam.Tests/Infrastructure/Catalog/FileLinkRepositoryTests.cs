using AudioMam.Domain.Catalog;
using AudioMam.Domain.Catalog.ValueObjects;
using AudioMam.Domain.Identity;
using AudioMam.Application.Catalog;
using AudioMam.Infrastructure.Persistence;
using AudioMam.Tests.Catalog;
using Dapper;
using FluentAssertions;
using Microsoft.Extensions.Configuration;
using Xunit;

namespace AudioMam.Tests.Infrastructure.Catalog;

/// <summary>
/// Sprint 10 T008 — FileLinkRepository + FileEntryRepository extensions against real PostgreSQL
/// (V6 <c>catalog.file_links</c>). Covers the link round-trip, the (file, folder) uniqueness
/// backstop, the subtree queries behind the folder-delete constraint (research D4), and the
/// shared shown-name reservation checks (research D2). Written first (Principle VIII).
/// </summary>
[Collection(CatalogDbCollection.Name)]
public sealed class FileLinkRepositoryTests(CatalogApiFactory factory) : IAsyncLifetime
{
    private static readonly DateTimeOffset Now = new(2026, 7, 7, 8, 0, 0, TimeSpan.Zero);

    public Task InitializeAsync() => factory.ResetAsync();

    public Task DisposeAsync() => Task.CompletedTask;

    private CatalogSession NewSession() => new(new ConfigurationBuilder()
        .AddInMemoryCollection(new Dictionary<string, string?>
        {
            ["ConnectionStrings:Catalog"] = factory.ConnectionString,
        }).Build());

    private static async Task<FolderId> SeedFolderAsync(CatalogSession session, FolderId? parent = null, int depth = 1)
    {
        var id = Guid.NewGuid();
        var tx = await session.BeginTransactionAsync(CancellationToken.None);
        await tx.Connection!.ExecuteAsync(
            "INSERT INTO catalog.folders (id, name, name_key, parent_id, owner_id, depth) " +
            "VALUES (@id, @name, @name, @parent, @owner, @depth)",
            new { id, name = $"folder-{id:N}", parent = parent?.Value, owner = SeedIds.AdminUser.Value, depth }, tx);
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
    public async Task Link_add_find_get_remove_round_trips()
    {
        await using var session = NewSession();
        var home = await SeedFolderAsync(session);
        var other = await SeedFolderAsync(session);
        var file = await SeedFileAsync(session, home, "root.wav");
        var repo = new FileLinkRepository(session);

        var link = FileLink.Create(file.Id, other, SeedIds.AdminUser, Now);
        await repo.AddAsync(link, CancellationToken.None);
        await session.CommitAsync(CancellationToken.None);

        await using var read = NewSession();
        var readRepo = new FileLinkRepository(read);

        (await readRepo.GetAsync(link.Id, CancellationToken.None)).Should().NotBeNull();
        var found = await readRepo.FindAsync(file.Id, other, CancellationToken.None);
        found.Should().NotBeNull();
        found!.Id.Should().Be(link.Id);
        found.FileId.Should().Be(file.Id);
        found.FolderId.Should().Be(other);

        await readRepo.RemoveAsync(link.Id, CancellationToken.None);
        await read.CommitAsync(CancellationToken.None);

        await using var verify = NewSession();
        (await new FileLinkRepository(verify).GetAsync(link.Id, CancellationToken.None)).Should().BeNull();
    }

    [Fact]
    public async Task Second_link_of_same_file_into_same_folder_is_refused()
    {
        await using var session = NewSession();
        var home = await SeedFolderAsync(session);
        var other = await SeedFolderAsync(session);
        var file = await SeedFileAsync(session, home, "root.wav");
        var repo = new FileLinkRepository(session);

        await repo.AddAsync(FileLink.Create(file.Id, other, SeedIds.AdminUser, Now), CancellationToken.None);

        var duplicate = () => repo.AddAsync(FileLink.Create(file.Id, other, SeedIds.AdminUser, Now), CancellationToken.None);

        await duplicate.Should().ThrowAsync<DuplicateLinkException>(
            "ux_file_links_file_folder allows one appearance per (file, folder)");
    }

    [Fact]
    public async Task HasAnyForFile_reflects_link_existence()
    {
        await using var session = NewSession();
        var home = await SeedFolderAsync(session);
        var other = await SeedFolderAsync(session);
        var file = await SeedFileAsync(session, home, "root.wav");
        var repo = new FileLinkRepository(session);

        (await repo.HasAnyForFileAsync(file.Id, CancellationToken.None)).Should().BeFalse();

        var link = FileLink.Create(file.Id, other, SeedIds.AdminUser, Now);
        await repo.AddAsync(link, CancellationToken.None);
        (await repo.HasAnyForFileAsync(file.Id, CancellationToken.None)).Should().BeTrue();

        await repo.RemoveAsync(link.Id, CancellationToken.None);
        (await repo.HasAnyForFileAsync(file.Id, CancellationToken.None)).Should().BeFalse();
    }

    [Fact]
    public async Task ExistsShownName_sees_live_files_and_link_roots()
    {
        await using var session = NewSession();
        var home = await SeedFolderAsync(session);
        var other = await SeedFolderAsync(session);
        var file = await SeedFileAsync(session, home, "Bản tin.wav");
        var links = new FileLinkRepository(session);
        var files = new FileEntryRepository(session);

        // The file occupies its name in its own folder…
        (await files.ExistsShownNameAsync(home, FileName.Create("bản tin.wav").ComparisonKey, CancellationToken.None))
            .Should().BeTrue("live file names count, case-insensitively");

        // …and nothing occupies it in the other folder until a link appears there.
        var key = file.Name.ComparisonKey;
        (await files.ExistsShownNameAsync(other, key, CancellationToken.None)).Should().BeFalse();

        await links.AddAsync(FileLink.Create(file.Id, other, SeedIds.AdminUser, Now), CancellationToken.None);
        (await files.ExistsShownNameAsync(other, key, CancellationToken.None))
            .Should().BeTrue("a link reserves its root's shown name in the containing folder");

        (await files.ExistsShownNameAsync(other, FileName.Create("free-name.wav").ComparisonKey, CancellationToken.None))
            .Should().BeFalse();
    }

    [Fact]
    public async Task HasLinksOutsideSubtree_is_true_only_for_outward_links()
    {
        await using var session = NewSession();
        var rootA = await SeedFolderAsync(session);
        var childB = await SeedFolderAsync(session, rootA, depth: 2);
        var rootC = await SeedFolderAsync(session);
        var file = await SeedFileAsync(session, childB, "shared.wav");
        var repo = new FileLinkRepository(session);

        // Link wholly inside the subtree (B → A): not outward.
        var inside = FileLink.Create(file.Id, rootA, SeedIds.AdminUser, Now);
        await repo.AddAsync(inside, CancellationToken.None);
        (await repo.HasLinksOutsideSubtreeAsync(rootA, CancellationToken.None))
            .Should().BeFalse("both the root file and the link live inside the subtree");

        // Link into C: outward from A's subtree.
        var outward = FileLink.Create(file.Id, rootC, SeedIds.AdminUser, Now);
        await repo.AddAsync(outward, CancellationToken.None);
        (await repo.HasLinksOutsideSubtreeAsync(rootA, CancellationToken.None)).Should().BeTrue();

        // But C's own subtree has no outward links FROM its files (the link's root lives in B).
        (await repo.HasLinksOutsideSubtreeAsync(rootC, CancellationToken.None))
            .Should().BeFalse("only links whose ROOT file lives inside the subtree count");
    }

    [Fact]
    public async Task RemoveInsideSubtree_deletes_links_in_descendants_only()
    {
        await using var session = NewSession();
        var rootA = await SeedFolderAsync(session);
        var childB = await SeedFolderAsync(session, rootA, depth: 2);
        var rootC = await SeedFolderAsync(session);
        var fileInC = await SeedFileAsync(session, rootC, "external.wav");
        var repo = new FileLinkRepository(session);

        var inSubtree = FileLink.Create(fileInC.Id, childB, SeedIds.AdminUser, Now);
        var elsewhere = FileLink.Create(fileInC.Id, rootC, SeedIds.AdminUser, Now);
        await repo.AddAsync(inSubtree, CancellationToken.None);
        await repo.AddAsync(elsewhere, CancellationToken.None);

        await repo.RemoveInsideSubtreeAsync(rootA, CancellationToken.None);

        (await repo.GetAsync(inSubtree.Id, CancellationToken.None))
            .Should().BeNull("the link's folder is inside the deleted subtree");
        (await repo.GetAsync(elsewhere.Id, CancellationToken.None))
            .Should().NotBeNull("links outside the subtree are untouched");
    }

    [Fact]
    public async Task HasShownNameCollision_in_link_folders_detects_clashes_for_a_rename()
    {
        await using var session = NewSession();
        var home = await SeedFolderAsync(session);
        var other = await SeedFolderAsync(session);
        var root = await SeedFileAsync(session, home, "original.wav");
        await SeedFileAsync(session, other, "clash.wav");
        var links = new FileLinkRepository(session);
        await links.AddAsync(FileLink.Create(root.Id, other, SeedIds.AdminUser, Now), CancellationToken.None);

        (await links.HasShownNameCollisionInLinkFoldersAsync(
                root.Id, FileName.Create("Clash.wav").ComparisonKey, CancellationToken.None))
            .Should().BeTrue("renaming the root to 'Clash.wav' would duplicate a live name where its link appears");

        (await links.HasShownNameCollisionInLinkFoldersAsync(
                root.Id, FileName.Create("still-free.wav").ComparisonKey, CancellationToken.None))
            .Should().BeFalse();
    }

    [Fact]
    public async Task Update_persists_rename_move_trash_and_restore()
    {
        await using var session = NewSession();
        var home = await SeedFolderAsync(session);
        var target = await SeedFolderAsync(session);
        var file = await SeedFileAsync(session, home, "Bản gốc.wav");
        var repo = new FileEntryRepository(session);

        file.Rename(FileName.Create("Bản tin sáng.wav"));
        file.MoveTo(target);
        await repo.UpdateAsync(file, CancellationToken.None);
        await session.CommitAsync(CancellationToken.None);

        await using var second = NewSession();
        var secondRepo = new FileEntryRepository(second);
        var loaded = await secondRepo.GetAsync(file.Id, CancellationToken.None);
        loaded.Should().NotBeNull();
        loaded!.Name.Value.Should().Be("Bản tin sáng.wav");
        loaded.FolderId.Should().Be(target);

        loaded.MarkDeleted(Now);
        await secondRepo.UpdateAsync(loaded, CancellationToken.None);
        await second.CommitAsync(CancellationToken.None);

        await using var third = NewSession();
        var thirdRepo = new FileEntryRepository(third);
        (await thirdRepo.GetAsync(file.Id, CancellationToken.None))
            .Should().BeNull("GetAsync excludes trashed entries");
        var trashed = await thirdRepo.GetIncludingDeletedAsync(file.Id, CancellationToken.None);
        trashed.Should().NotBeNull("restore must be able to load a trashed entry");
        trashed!.IsDeleted.Should().BeTrue();
        trashed.DeletedAt.Should().NotBeNull();

        trashed.Restore();
        await thirdRepo.UpdateAsync(trashed, CancellationToken.None);
        await third.CommitAsync(CancellationToken.None);

        await using var fourth = NewSession();
        var restored = await new FileEntryRepository(fourth).GetAsync(file.Id, CancellationToken.None);
        restored.Should().NotBeNull();
        restored!.IsDeleted.Should().BeFalse();
        restored.DeletedAt.Should().BeNull();
        restored.Name.Value.Should().Be("Bản tin sáng.wav");
    }

    [Fact]
    public async Task Update_into_a_taken_name_maps_the_unique_violation()
    {
        await using var session = NewSession();
        var home = await SeedFolderAsync(session);
        await SeedFileAsync(session, home, "taken.wav");
        var file = await SeedFileAsync(session, home, "free.wav");
        var repo = new FileEntryRepository(session);

        file.Rename(FileName.Create("taken.wav"));
        var act = () => repo.UpdateAsync(file, CancellationToken.None);

        await act.Should().ThrowAsync<DuplicateFileNameException>(
            "ux_files_folder_namekey backstops rename/move collisions at the database");
    }
}
