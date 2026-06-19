using AudioMam.Application.Abstractions;
using AudioMam.Application.Catalog;
using AudioMam.Application.Catalog.BrowseFolder;
using AudioMam.Application.Catalog.CreateFolder;
using AudioMam.Application.Catalog.DeleteFolder;
using AudioMam.Domain.Catalog;
using AudioMam.Domain.Catalog.Ports;
using AudioMam.Domain.Catalog.ValueObjects;
using AudioMam.Domain.Identity;
using FluentAssertions;
using NSubstitute;
using Xunit;

namespace AudioMam.Tests.Application.Catalog;

public class FolderHandlersTests
{
    private readonly IFolderRepository _folders = Substitute.For<IFolderRepository>();
    private readonly IUnitOfWork _uow = Substitute.For<IUnitOfWork>();
    private readonly IFolderContentReader _contentReader = Substitute.For<IFolderContentReader>();

    [Fact]
    public async Task Create_root_persists_and_commits()
    {
        _folders.ExistsWithNameAsync(null, Arg.Any<string>(), Arg.Any<CancellationToken>()).Returns(false);
        var sut = new CreateFolderHandler(_folders, _uow);

        var dto = await sut.ExecuteAsync(
            new CreateFolderCommand(Guid.NewGuid(), "Newsroom", ParentId: null, IsPersonal: false),
            CancellationToken.None);

        dto.Name.Should().Be("Newsroom");
        dto.ParentId.Should().BeNull();
        await _folders.Received(1).AddAsync(Arg.Any<Folder>(), Arg.Any<CancellationToken>());
        await _uow.Received(1).SaveChangesAsync(Arg.Any<CancellationToken>());
    }

    [Fact]
    public async Task Create_with_duplicate_name_is_rejected_and_not_committed()
    {
        _folders.ExistsWithNameAsync(null, Arg.Any<string>(), Arg.Any<CancellationToken>()).Returns(true);
        var sut = new CreateFolderHandler(_folders, _uow);

        var act = () => sut.ExecuteAsync(
            new CreateFolderCommand(Guid.NewGuid(), "Newsroom", null, false), CancellationToken.None);

        await act.Should().ThrowAsync<DuplicateFolderNameException>();
        await _uow.DidNotReceive().SaveChangesAsync(Arg.Any<CancellationToken>());
    }

    [Fact]
    public async Task Create_child_under_missing_parent_throws_not_found()
    {
        var parentId = Guid.NewGuid();
        _folders.GetAsync(new FolderId(parentId), Arg.Any<CancellationToken>()).Returns((Folder?)null);
        var sut = new CreateFolderHandler(_folders, _uow);

        var act = () => sut.ExecuteAsync(
            new CreateFolderCommand(Guid.NewGuid(), "Child", parentId, false), CancellationToken.None);

        await act.Should().ThrowAsync<FolderNotFoundException>();
    }

    [Fact]
    public async Task Browse_missing_folder_throws_not_found()
    {
        var id = Guid.NewGuid();
        _folders.GetAsync(new FolderId(id), Arg.Any<CancellationToken>()).Returns((Folder?)null);
        var sut = new BrowseFolderHandler(_folders, _contentReader);

        var act = () => sut.ExecuteAsync(new BrowseFolderQuery(id), CancellationToken.None);

        await act.Should().ThrowAsync<FolderNotFoundException>();
    }

    [Fact]
    public async Task Delete_soft_deletes_subtree_and_commits()
    {
        var id = Guid.NewGuid();
        _folders.GetAsync(new FolderId(id), Arg.Any<CancellationToken>())
            .Returns(Folder.CreateRoot(FolderName.Create("X"), UserId.New(), false));
        var sut = new DeleteFolderHandler(_folders, _uow, TimeProvider.System);

        await sut.ExecuteAsync(new DeleteFolderCommand(id), CancellationToken.None);

        await _folders.Received(1).SoftDeleteSubtreeAsync(
            new FolderId(id), Arg.Any<DateTimeOffset>(), Arg.Any<CancellationToken>());
        await _uow.Received(1).SaveChangesAsync(Arg.Any<CancellationToken>());
    }
}
