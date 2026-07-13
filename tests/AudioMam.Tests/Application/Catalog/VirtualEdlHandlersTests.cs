using AudioMam.Application.Abstractions;
using AudioMam.Application.Catalog;
using AudioMam.Application.Catalog.GetVirtualEdl;
using AudioMam.Application.Catalog.SaveVirtualEdl;
using AudioMam.Application.Catalog.TrashFileEntry;
using AudioMam.Application.Catalog.UpdateVirtualEdl;
using AudioMam.Domain.Catalog;
using AudioMam.Domain.Catalog.Ports;
using AudioMam.Domain.Catalog.ValueObjects;
using AudioMam.Domain.Identity;
using FluentAssertions;
using NSubstitute;
using Xunit;

namespace AudioMam.Tests.Application.Catalog;

/// <summary>
/// Sprint 22 US4 (T045/T046) — the virtual-EDL handlers with substituted ports: save creates a
/// kind=edl entry + verbatim document + client-supplied references + Created history; update
/// re-saves IN PLACE (EdlUpdated history) and refuses non-EDL targets; get is verbatim; and the
/// trash constraint WARNS (FileReferencedByEdlException) when a live EDL references the source —
/// bypassed only by Confirm, while the link/status hard blocks still apply.
/// </summary>
public sealed class VirtualEdlHandlersTests
{
    private static readonly UserId Owner = new(Guid.NewGuid());
    private static readonly GroupId Group = new(Guid.NewGuid());
    private static readonly CategoryId Category = new(Guid.NewGuid());
    private static readonly StatusId Status = new(Guid.NewGuid());
    private const string Doc = """{"version":7,"timeline":{"sampleRate":48000},"tracks":[]}""";

    private readonly Folder _folder = Folder.CreateRoot(FolderName.Create("Dự án"), Owner, isPersonal: false);

    private readonly IFolderRepository _folders = Substitute.For<IFolderRepository>();
    private readonly IFileEntryRepository _files = Substitute.For<IFileEntryRepository>();
    private readonly IFileEdlRepository _edl = Substitute.For<IFileEdlRepository>();
    private readonly IFileLinkRepository _links = Substitute.For<IFileLinkRepository>();
    private readonly IReferenceDataReader _references = Substitute.For<IReferenceDataReader>();
    private readonly IFolderAccessEvaluator _access = Substitute.For<IFolderAccessEvaluator>();
    private readonly IFileHistoryRepository _history = Substitute.For<IFileHistoryRepository>();
    private readonly IUnitOfWork _uow = Substitute.For<IUnitOfWork>();

    private void SetupFolderWithRights(params AccessRight[] rights)
    {
        _folders.GetAsync(_folder.Id, Arg.Any<CancellationToken>()).Returns(_folder);
        _access.GetEffectiveRightsAsync(Owner, _folder, Arg.Any<CancellationToken>())
            .Returns(new HashSet<AccessRight>(rights));
        _references.GetPrimaryGroupAsync(Owner, Arg.Any<CancellationToken>()).Returns(Group);
        _references.GetDefaultCategoryAsync(Arg.Any<CancellationToken>()).Returns(Category);
        _references.GetInitialStatusAsync(Arg.Any<CancellationToken>()).Returns(Status);
        _files.ExistsShownNameAsync(Arg.Any<FolderId>(), Arg.Any<string>(), Arg.Any<CancellationToken>())
            .Returns(false);
    }

    [Fact]
    public async Task Save_creates_an_edl_entry_with_document_references_and_Created_history()
    {
        SetupFolderWithRights(AccessRight.Browse, AccessRight.Read, AccessRight.Write);
        var sut = new SaveVirtualEdlHandler(_folders, _files, _edl, _references, _access, _history, _uow, TimeProvider.System);
        var sourceId = Guid.NewGuid();

        var dto = await sut.ExecuteAsync(
            new SaveVirtualEdlCommand(_folder.Id.Value, Owner.Value, "dự án", Doc, [sourceId]), CancellationToken.None);

        dto.Kind.Should().Be("edl");
        dto.Media.Should().BeNull();
        await _files.Received(1).AddAsync(Arg.Is<FileEntry>(f => f.Kind == FileKind.Edl), Arg.Any<CancellationToken>());
        await _edl.Received(1).UpsertDocumentAsync(Arg.Any<FileId>(), Arg.Any<EdlDocument>(), Arg.Any<DateTimeOffset>(), Arg.Any<CancellationToken>());
        await _edl.Received(1).ReplaceReferencesAsync(
            Arg.Any<FileId>(), Arg.Is<IReadOnlyCollection<FileId>>(ids => ids.Single().Value == sourceId), Arg.Any<CancellationToken>());
        await _history.Received(1).AppendAsync(
            Arg.Is<FileHistoryEntry>(h => h.Kind == FileHistoryKind.Created), Arg.Any<CancellationToken>());
    }

    [Fact]
    public async Task Save_without_write_permission_is_refused()
    {
        SetupFolderWithRights(AccessRight.Browse, AccessRight.Read);
        var sut = new SaveVirtualEdlHandler(_folders, _files, _edl, _references, _access, _history, _uow, TimeProvider.System);

        var act = () => sut.ExecuteAsync(
            new SaveVirtualEdlCommand(_folder.Id.Value, Owner.Value, "x", Doc, []), CancellationToken.None);

        await act.Should().ThrowAsync<AccessDeniedException>();
        await _files.DidNotReceive().AddAsync(Arg.Any<FileEntry>(), Arg.Any<CancellationToken>());
    }

    private FileEntry EdlFile() =>
        FileEntry.CreateVirtualEdl(_folder.Id, FileName.Create("edl"), Owner, null, Group, Category, Status);

    private FileEntry AudioFile() =>
        FileEntry.Create(_folder.Id, FileName.Create("audio"), Owner, null, Group, Category, Status);

    [Fact]
    public async Task Update_re_saves_in_place_with_EdlUpdated_history()
    {
        var file = EdlFile();
        _files.GetAsync(file.Id, Arg.Any<CancellationToken>()).Returns(file);
        var sut = new UpdateVirtualEdlHandler(_files, _folders, _access, _edl, _history, _uow, TimeProvider.System);

        await sut.ExecuteAsync(new UpdateVirtualEdlCommand(file.Id.Value, Owner.Value, Doc, []), CancellationToken.None);

        await _edl.Received(1).UpsertDocumentAsync(file.Id, Arg.Any<EdlDocument>(), Arg.Any<DateTimeOffset>(), Arg.Any<CancellationToken>());
        await _history.Received(1).AppendAsync(
            Arg.Is<FileHistoryEntry>(h => h.Kind == FileHistoryKind.EdlUpdated), Arg.Any<CancellationToken>());
    }

    [Fact]
    public async Task Update_refuses_a_non_edl_target()
    {
        var file = AudioFile();
        _files.GetAsync(file.Id, Arg.Any<CancellationToken>()).Returns(file);
        var sut = new UpdateVirtualEdlHandler(_files, _folders, _access, _edl, _history, _uow, TimeProvider.System);

        var act = () => sut.ExecuteAsync(new UpdateVirtualEdlCommand(file.Id.Value, Owner.Value, Doc, []), CancellationToken.None);

        await act.Should().ThrowAsync<NotAnEdlFileException>();
    }

    [Fact]
    public async Task Get_returns_the_document_verbatim()
    {
        var file = EdlFile();
        _files.GetAsync(file.Id, Arg.Any<CancellationToken>()).Returns(file);
        _edl.GetDocumentAsync(file.Id, Arg.Any<CancellationToken>()).Returns(EdlDocument.Create(Doc));
        var sut = new GetVirtualEdlHandler(_files, _folders, _access, _edl);

        var dto = await sut.ExecuteAsync(new GetVirtualEdlQuery(file.Id.Value, Owner.Value), CancellationToken.None);

        dto.Document.Should().Be(Doc);
    }

    // --- T046: the trash warn-then-confirm constraint ---

    private TrashFileEntryHandler TrashHandler() =>
        new(_files, _links, _folders, _access, _references, _edl, _history, _uow, TimeProvider.System);

    private FileEntry LiveSource()
    {
        var file = AudioFile();
        _files.GetAsync(file.Id, Arg.Any<CancellationToken>()).Returns(file);
        _links.HasAnyForFileAsync(file.Id, Arg.Any<CancellationToken>()).Returns(false);
        _references.GetStatusAsync(file.StatusId, Arg.Any<CancellationToken>())
            .Returns(new Status(file.StatusId, "New", IsInitial: true, IsProtected: false));
        return file;
    }

    [Fact]
    public async Task Trash_of_an_edl_referenced_source_warns_with_the_referrer_names()
    {
        var file = LiveSource();
        _edl.HasReferencesToFileAsync(file.Id, Arg.Any<CancellationToken>()).Returns(true);
        _edl.ListReferencingAsync(file.Id, Arg.Any<CancellationToken>())
            .Returns([new EdlReferrer(new FileId(Guid.NewGuid()), "S22 project")]);

        var act = () => TrashHandler().ExecuteAsync(
            new TrashFileEntryCommand(file.Id.Value, Owner.Value), CancellationToken.None);

        (await act.Should().ThrowAsync<FileReferencedByEdlException>())
            .Which.ReferencedBy.Single().Name.Should().Be("S22 project");
        await _files.DidNotReceive().UpdateAsync(Arg.Any<FileEntry>(), Arg.Any<CancellationToken>());
    }

    [Fact]
    public async Task Confirm_bypasses_only_the_edl_warning()
    {
        var file = LiveSource();
        _edl.HasReferencesToFileAsync(file.Id, Arg.Any<CancellationToken>()).Returns(true);

        await TrashHandler().ExecuteAsync(
            new TrashFileEntryCommand(file.Id.Value, Owner.Value, Confirm: true), CancellationToken.None);

        await _files.Received(1).UpdateAsync(Arg.Is<FileEntry>(f => f.IsDeleted), Arg.Any<CancellationToken>());
    }

    [Fact]
    public async Task Confirm_never_bypasses_the_link_hard_block()
    {
        var file = LiveSource();
        _links.HasAnyForFileAsync(file.Id, Arg.Any<CancellationToken>()).Returns(true);

        var act = () => TrashHandler().ExecuteAsync(
            new TrashFileEntryCommand(file.Id.Value, Owner.Value, Confirm: true), CancellationToken.None);

        await act.Should().ThrowAsync<FileLinkedException>();
    }

    [Fact]
    public async Task An_unreferenced_source_trashes_exactly_as_before()
    {
        var file = LiveSource();
        _edl.HasReferencesToFileAsync(file.Id, Arg.Any<CancellationToken>()).Returns(false);

        await TrashHandler().ExecuteAsync(
            new TrashFileEntryCommand(file.Id.Value, Owner.Value), CancellationToken.None);

        await _files.Received(1).UpdateAsync(Arg.Is<FileEntry>(f => f.IsDeleted), Arg.Any<CancellationToken>());
    }
}
