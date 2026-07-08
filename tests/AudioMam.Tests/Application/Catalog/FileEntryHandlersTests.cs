using AudioMam.Application.Abstractions;
using AudioMam.Application.Catalog;
using AudioMam.Application.Catalog.CreateFileEntry;
using AudioMam.Application.Catalog.GetFileEntry;
using AudioMam.Domain.Catalog;
using AudioMam.Domain.Catalog.Ports;
using AudioMam.Domain.Catalog.ValueObjects;
using AudioMam.Domain.Identity;
using FluentAssertions;
using NSubstitute;
using Xunit;

namespace AudioMam.Tests.Application.Catalog;

/// <summary>CreateFileEntry/GetFileEntry orchestration with substituted ports (US1: FR-001..FR-003,
/// FR-010 referential integrity at creation).</summary>
public class FileEntryHandlersTests
{
    private readonly IFolderRepository _folders = Substitute.For<IFolderRepository>();
    private readonly IFileEntryRepository _files = Substitute.For<IFileEntryRepository>();
    private readonly IReferenceDataReader _references = Substitute.For<IReferenceDataReader>();
    private readonly IUnitOfWork _uow = Substitute.For<IUnitOfWork>();

    private readonly Folder _folder;
    private readonly UserId _owner = UserId.New();
    private readonly GroupId _primaryGroup = new(Guid.NewGuid());
    private readonly CategoryId _defaultCategory = CategoryId.New();
    private readonly StatusId _initialStatus = StatusId.New();

    private readonly IFolderAccessEvaluator _access = Substitute.For<IFolderAccessEvaluator>();

    public FileEntryHandlersTests()
    {
        _folder = Folder.CreateRoot(FolderName.Create("Newsroom"), _owner, isPersonal: false);
        _folders.GetAsync(_folder.Id, Arg.Any<CancellationToken>()).Returns(_folder);

        _references.GroupExistsAsync(Arg.Any<GroupId>(), Arg.Any<CancellationToken>()).Returns(true);
        _references.CategoryExistsAsync(Arg.Any<CategoryId>(), Arg.Any<CancellationToken>()).Returns(true);
        _references.StatusExistsAsync(Arg.Any<StatusId>(), Arg.Any<CancellationToken>()).Returns(true);
        _references.GetPrimaryGroupAsync(_owner, Arg.Any<CancellationToken>()).Returns(_primaryGroup);
        _references.GetDefaultCategoryAsync(Arg.Any<CancellationToken>()).Returns(_defaultCategory);
        _references.GetInitialStatusAsync(Arg.Any<CancellationToken>()).Returns(_initialStatus);
        _access.GetEffectiveRightsAsync(Arg.Any<UserId>(), Arg.Any<Folder>(), Arg.Any<CancellationToken>())
            .Returns(FolderAccessPolicy.FullRights);
    }

    private readonly IFileHistoryRepository _history = Substitute.For<IFileHistoryRepository>();

    private CreateFileEntryHandler CreateHandler()
        => new(_folders, _files, _references, _access, _history, _uow, TimeProvider.System);

    private CreateFileEntryCommand Command(
        string name = "Take 1", Guid? group = null, Guid? category = null, Guid? status = null)
        => new(_folder.Id.Value, _owner.Value, name, Title: null, group, category, status);

    [Fact]
    public async Task Create_with_only_a_name_applies_the_defaults()
    {
        var dto = await CreateHandler().ExecuteAsync(Command(), CancellationToken.None);

        dto.OwnerId.Should().Be(_owner.Value);
        dto.GroupId.Should().Be(_primaryGroup.Value);
        dto.CategoryId.Should().Be(_defaultCategory.Value);
        dto.StatusId.Should().Be(_initialStatus.Value);
        await _files.Received(1).AddAsync(Arg.Any<FileEntry>(), Arg.Any<CancellationToken>());
        await _uow.Received(1).SaveChangesAsync(Arg.Any<CancellationToken>());
    }

    [Fact]
    public async Task Create_with_all_fields_keeps_them()
    {
        var group = Guid.NewGuid();
        var category = Guid.NewGuid();
        var status = Guid.NewGuid();

        var dto = await CreateHandler().ExecuteAsync(
            Command(group: group, category: category, status: status), CancellationToken.None);

        dto.GroupId.Should().Be(group);
        dto.CategoryId.Should().Be(category);
        dto.StatusId.Should().Be(status);
    }

    [Fact]
    public async Task Create_in_missing_folder_is_not_found()
    {
        var missing = Guid.NewGuid();
        var cmd = new CreateFileEntryCommand(missing, _owner.Value, "Take 1", null, null, null, null);

        await FluentActions.Awaiting(() => CreateHandler().ExecuteAsync(cmd, CancellationToken.None))
            .Should().ThrowAsync<FolderNotFoundException>();
    }

    [Fact]
    public async Task Create_duplicate_name_in_folder_conflicts()
    {
        _files.ExistsShownNameAsync(_folder.Id, Arg.Any<string>(), Arg.Any<CancellationToken>()).Returns(true);

        await FluentActions.Awaiting(() => CreateHandler().ExecuteAsync(Command(), CancellationToken.None))
            .Should().ThrowAsync<DuplicateFileNameException>();
        await _files.DidNotReceive().AddAsync(Arg.Any<FileEntry>(), Arg.Any<CancellationToken>());
    }

    [Theory]
    [InlineData("group")]
    [InlineData("category")]
    [InlineData("status")]
    public async Task Create_with_unknown_reference_is_rejected_and_nothing_is_stored(string kind)
    {
        var unknown = Guid.NewGuid();
        switch (kind)
        {
            case "group":
                _references.GroupExistsAsync(new GroupId(unknown), Arg.Any<CancellationToken>()).Returns(false);
                break;
            case "category":
                _references.CategoryExistsAsync(new CategoryId(unknown), Arg.Any<CancellationToken>()).Returns(false);
                break;
            default:
                _references.StatusExistsAsync(new StatusId(unknown), Arg.Any<CancellationToken>()).Returns(false);
                break;
        }
        var cmd = Command(
            group: kind == "group" ? unknown : null,
            category: kind == "category" ? unknown : null,
            status: kind == "status" ? unknown : null);

        await FluentActions.Awaiting(() => CreateHandler().ExecuteAsync(cmd, CancellationToken.None))
            .Should().ThrowAsync<UnknownReferenceException>();
        await _files.DidNotReceive().AddAsync(Arg.Any<FileEntry>(), Arg.Any<CancellationToken>());
    }

    [Fact]
    public async Task Get_returns_all_metadata()
    {
        var file = FileEntry.Create(_folder.Id, FileName.Create("Bản tin"), _owner,
            FileTitle.Create("Title"), _primaryGroup, _defaultCategory, _initialStatus);
        _files.GetAsync(file.Id, Arg.Any<CancellationToken>()).Returns(file);

        var dto = await new GetFileEntryHandler(_files, _folders, _access).ExecuteAsync(
            new GetFileEntryQuery(file.Id.Value, _owner.Value), CancellationToken.None);

        dto.Name.Should().Be("Bản tin");
        dto.Title.Should().Be("Title");
        dto.FolderId.Should().Be(_folder.Id.Value);
    }

    [Fact]
    public async Task Get_missing_or_deleted_is_not_found()
    {
        var query = new GetFileEntryQuery(Guid.NewGuid(), _owner.Value);

        await FluentActions.Awaiting(() => new GetFileEntryHandler(_files, _folders, _access)
                .ExecuteAsync(query, CancellationToken.None))
            .Should().ThrowAsync<FileEntryNotFoundException>();
    }

    [Fact]
    public async Task Get_without_read_right_is_hidden_as_not_found_but_file_owner_always_reads()
    {
        var fileOwner = UserId.New();
        var file = FileEntry.Create(_folder.Id, FileName.Create("Secret"), fileOwner,
            title: null, _primaryGroup, _defaultCategory, _initialStatus);
        _files.GetAsync(file.Id, Arg.Any<CancellationToken>()).Returns(file);
        _access.GetEffectiveRightsAsync(Arg.Any<UserId>(), Arg.Any<Folder>(), Arg.Any<CancellationToken>())
            .Returns(new HashSet<AccessRight>());

        // A stranger without read on the folder: hidden.
        await FluentActions.Awaiting(() => new GetFileEntryHandler(_files, _folders, _access)
                .ExecuteAsync(new GetFileEntryQuery(file.Id.Value, Guid.NewGuid()), CancellationToken.None))
            .Should().ThrowAsync<FileEntryNotFoundException>();

        // The file's own owner: always allowed (FR-012), no folder rights needed.
        var dto = await new GetFileEntryHandler(_files, _folders, _access)
            .ExecuteAsync(new GetFileEntryQuery(file.Id.Value, fileOwner.Value), CancellationToken.None);
        dto.Name.Should().Be("Secret");
    }
}
