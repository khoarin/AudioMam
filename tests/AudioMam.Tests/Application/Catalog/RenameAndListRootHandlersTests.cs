using AudioMam.Application.Abstractions;
using AudioMam.Application.Catalog;
using AudioMam.Application.Catalog.ListRootFolders;
using AudioMam.Application.Catalog.RenameFolder;
using AudioMam.Domain.Catalog;
using AudioMam.Domain.Catalog.Ports;
using AudioMam.Domain.Catalog.ValueObjects;
using AudioMam.Domain.Identity;
using FluentAssertions;
using NSubstitute;
using Xunit;

namespace AudioMam.Tests.Application.Catalog;

public class RenameAndListRootHandlersTests
{
    private readonly IFolderRepository _folders = Substitute.For<IFolderRepository>();
    private readonly IUnitOfWork _uow = Substitute.For<IUnitOfWork>();
    private readonly IFolderAccessEvaluator _access = Substitute.For<IFolderAccessEvaluator>();

    public RenameAndListRootHandlersTests()
        => _access.GetEffectiveRightsAsync(Arg.Any<UserId>(), Arg.Any<Folder>(), Arg.Any<CancellationToken>())
            .Returns(FolderAccessPolicy.FullRights);

    private static Folder Root(string name, UserId owner)
        => Folder.CreateRoot(FolderName.Create(name), owner, isPersonal: false);

    [Fact]
    public async Task Rename_to_a_free_name_updates_and_commits()
    {
        var folder = Root("Newsroom", UserId.New());
        _folders.GetAsync(folder.Id, Arg.Any<CancellationToken>()).Returns(folder);
        _folders.ExistsWithNameAsync(null, Arg.Any<string>(), Arg.Any<CancellationToken>()).Returns(false);
        var sut = new RenameFolderHandler(_folders, _access, _uow);

        var dto = await sut.ExecuteAsync(new RenameFolderCommand(folder.Id.Value, "Sports", folder.OwnerId.Value), CancellationToken.None);

        dto.Name.Should().Be("Sports");
        await _folders.Received(1).UpdateAsync(folder, Arg.Any<CancellationToken>());
        await _uow.Received(1).SaveChangesAsync(Arg.Any<CancellationToken>());
    }

    [Fact]
    public async Task Rename_to_a_duplicate_sibling_is_rejected_and_not_committed()
    {
        var folder = Root("Newsroom", UserId.New());
        _folders.GetAsync(folder.Id, Arg.Any<CancellationToken>()).Returns(folder);
        _folders.ExistsWithNameAsync(null, Arg.Any<string>(), Arg.Any<CancellationToken>()).Returns(true);
        var sut = new RenameFolderHandler(_folders, _access, _uow);

        var act = () => sut.ExecuteAsync(new RenameFolderCommand(folder.Id.Value, "Sports", folder.OwnerId.Value), CancellationToken.None);

        await act.Should().ThrowAsync<DuplicateFolderNameException>();
        await _folders.DidNotReceive().UpdateAsync(Arg.Any<Folder>(), Arg.Any<CancellationToken>());
        await _uow.DidNotReceive().SaveChangesAsync(Arg.Any<CancellationToken>());
    }

    [Fact]
    public async Task Rename_to_same_name_differing_only_by_case_does_not_trigger_duplicate_check()
    {
        var folder = Root("Newsroom", UserId.New());
        _folders.GetAsync(folder.Id, Arg.Any<CancellationToken>()).Returns(folder);
        var sut = new RenameFolderHandler(_folders, _access, _uow);

        var dto = await sut.ExecuteAsync(new RenameFolderCommand(folder.Id.Value, "NEWSROOM", folder.OwnerId.Value), CancellationToken.None);

        dto.Name.Should().Be("NEWSROOM");
        await _folders.DidNotReceive().ExistsWithNameAsync(
            Arg.Any<FolderId?>(), Arg.Any<string>(), Arg.Any<CancellationToken>());
        await _uow.Received(1).SaveChangesAsync(Arg.Any<CancellationToken>());
    }

    [Fact]
    public async Task Rename_missing_folder_throws_not_found()
    {
        var id = Guid.NewGuid();
        _folders.GetAsync(new FolderId(id), Arg.Any<CancellationToken>()).Returns((Folder?)null);
        var sut = new RenameFolderHandler(_folders, _access, _uow);

        var act = () => sut.ExecuteAsync(new RenameFolderCommand(id, "Whatever", Guid.NewGuid()), CancellationToken.None);

        await act.Should().ThrowAsync<FolderNotFoundException>();
    }

    [Fact]
    public async Task ListRoots_returns_the_owners_roots_mapped_to_dtos()
    {
        var owner = UserId.New();
        _folders.GetRootsAsync(owner, Arg.Any<CancellationToken>())
            .Returns(new List<Folder> { Root("Newsroom", owner), Root("Archive", owner) });
        var sut = new ListRootFoldersHandler(_folders);

        var roots = await sut.ExecuteAsync(new ListRootFoldersQuery(owner.Value), CancellationToken.None);

        roots.Should().HaveCount(2);
        roots.Select(r => r.Name).Should().Contain(new[] { "Newsroom", "Archive" });
        roots.Should().OnlyContain(r => r.ParentId == null);
    }
}
