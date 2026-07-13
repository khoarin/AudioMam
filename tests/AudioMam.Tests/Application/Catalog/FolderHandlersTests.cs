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
    private readonly IFileLinkRepository _links = Substitute.For<IFileLinkRepository>();
    private readonly IUnitOfWork _uow = Substitute.For<IUnitOfWork>();
    private readonly IFolderContentReader _contentReader = Substitute.For<IFolderContentReader>();
    private readonly IFolderAccessEvaluator _access = Substitute.For<IFolderAccessEvaluator>();

    public FolderHandlersTests()
        => _access.GetEffectiveRightsAsync(Arg.Any<UserId>(), Arg.Any<Folder>(), Arg.Any<CancellationToken>())
            .Returns(FolderAccessPolicy.FullRights);

    [Fact]
    public async Task Create_root_persists_and_commits()
    {
        _folders.ExistsWithNameAsync(null, Arg.Any<string>(), Arg.Any<CancellationToken>()).Returns(false);
        var sut = new CreateFolderHandler(_folders, _access, _uow);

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
        var sut = new CreateFolderHandler(_folders, _access, _uow);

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
        var sut = new CreateFolderHandler(_folders, _access, _uow);

        var act = () => sut.ExecuteAsync(
            new CreateFolderCommand(Guid.NewGuid(), "Child", parentId, false), CancellationToken.None);

        await act.Should().ThrowAsync<FolderNotFoundException>();
    }

    [Fact]
    public async Task Create_child_without_write_right_is_denied()
    {
        var owner = UserId.New();
        var parent = Folder.CreateRoot(FolderName.Create("Foreign"), owner, isPersonal: false);
        _folders.GetAsync(parent.Id, Arg.Any<CancellationToken>()).Returns(parent);
        _access.GetEffectiveRightsAsync(Arg.Any<UserId>(), parent, Arg.Any<CancellationToken>())
            .Returns(new HashSet<AccessRight> { AccessRight.Browse, AccessRight.Read });
        var sut = new CreateFolderHandler(_folders, _access, _uow);

        var act = () => sut.ExecuteAsync(
            new CreateFolderCommand(Guid.NewGuid(), "Child", parent.Id.Value, false), CancellationToken.None);

        await act.Should().ThrowAsync<AccessDeniedException>();
        await _uow.DidNotReceive().SaveChangesAsync(Arg.Any<CancellationToken>());
    }

    [Fact]
    public async Task Browse_missing_folder_throws_not_found()
    {
        var id = Guid.NewGuid();
        _folders.GetAsync(new FolderId(id), Arg.Any<CancellationToken>()).Returns((Folder?)null);
        var sut = new BrowseFolderHandler(_folders, _contentReader, _access);

        var act = () => sut.ExecuteAsync(new BrowseFolderQuery(id, Guid.NewGuid()), CancellationToken.None);

        await act.Should().ThrowAsync<FolderNotFoundException>();
    }

    [Fact]
    public async Task Browse_without_the_browse_right_is_hidden_as_not_found()
    {
        var folder = Folder.CreateRoot(FolderName.Create("Foreign"), UserId.New(), isPersonal: false);
        _folders.GetAsync(folder.Id, Arg.Any<CancellationToken>()).Returns(folder);
        _access.GetEffectiveRightsAsync(Arg.Any<UserId>(), folder, Arg.Any<CancellationToken>())
            .Returns(new HashSet<AccessRight>());
        var sut = new BrowseFolderHandler(_folders, _contentReader, _access);

        var act = () => sut.ExecuteAsync(
            new BrowseFolderQuery(folder.Id.Value, Guid.NewGuid()), CancellationToken.None);

        await act.Should().ThrowAsync<FolderNotFoundException>();
    }

    [Fact]
    public async Task Delete_soft_deletes_subtree_and_commits()
    {
        var id = Guid.NewGuid();
        _folders.GetAsync(new FolderId(id), Arg.Any<CancellationToken>())
            .Returns(Folder.CreateRoot(FolderName.Create("X"), UserId.New(), false));
        var sut = new DeleteFolderHandler(_folders, _links, _access, Substitute.For<AudioMam.Domain.Catalog.Ports.IFileEdlRepository>(), _uow, TimeProvider.System);

        await sut.ExecuteAsync(new DeleteFolderCommand(id, Guid.NewGuid()), CancellationToken.None);

        await _folders.Received(1).SoftDeleteSubtreeAsync(
            new FolderId(id), Arg.Any<DateTimeOffset>(), Arg.Any<CancellationToken>());
        await _uow.Received(1).SaveChangesAsync(Arg.Any<CancellationToken>());
    }

    [Fact]
    public async Task Delete_without_the_delete_right_is_denied()
    {
        var folder = Folder.CreateRoot(FolderName.Create("Foreign"), UserId.New(), isPersonal: false);
        _folders.GetAsync(folder.Id, Arg.Any<CancellationToken>()).Returns(folder);
        _access.GetEffectiveRightsAsync(Arg.Any<UserId>(), folder, Arg.Any<CancellationToken>())
            .Returns(new HashSet<AccessRight> { AccessRight.Browse, AccessRight.Read });
        var sut = new DeleteFolderHandler(_folders, _links, _access, Substitute.For<AudioMam.Domain.Catalog.Ports.IFileEdlRepository>(), _uow, TimeProvider.System);

        var act = () => sut.ExecuteAsync(
            new DeleteFolderCommand(folder.Id.Value, Guid.NewGuid()), CancellationToken.None);

        await act.Should().ThrowAsync<AccessDeniedException>();
        await _folders.DidNotReceive().SoftDeleteSubtreeAsync(
            Arg.Any<FolderId>(), Arg.Any<DateTimeOffset>(), Arg.Any<CancellationToken>());
    }
}
