using System.Text.Json;
using AudioMam.Application.Abstractions;
using AudioMam.Application.Catalog;
using AudioMam.Application.Catalog.ChangeFileStatus;
using AudioMam.Domain.Catalog;
using AudioMam.Domain.Catalog.Ports;
using AudioMam.Domain.Catalog.ValueObjects;
using AudioMam.Domain.Identity;
using FluentAssertions;
using NSubstitute;
using Xunit;

namespace AudioMam.Tests.Application.Catalog;

/// <summary>
/// Sprint 11 T020 — ChangeFileStatus orchestration with substituted ports (feature 018 US2):
/// free-form transitions over the seeded set, unknown-status refusal, same-status no-op,
/// trashed refusal, rights, and the status_changed history entry. Written first (Principle VIII).
/// </summary>
public class ChangeFileStatusTests
{
    private readonly IFileEntryRepository _files = Substitute.For<IFileEntryRepository>();
    private readonly IFolderRepository _folders = Substitute.For<IFolderRepository>();
    private readonly IFolderAccessEvaluator _access = Substitute.For<IFolderAccessEvaluator>();
    private readonly IReferenceDataReader _references = Substitute.For<IReferenceDataReader>();
    private readonly IFileHistoryRepository _history = Substitute.For<IFileHistoryRepository>();
    private readonly IUnitOfWork _uow = Substitute.For<IUnitOfWork>();
    private static readonly DateTimeOffset Now = new(2026, 7, 7, 10, 0, 0, TimeSpan.Zero);

    private readonly Folder _folder;
    private readonly UserId _owner = UserId.New();
    private readonly StatusId _new = StatusId.New();
    private readonly StatusId _archived = StatusId.New();
    private readonly FileEntry _file;

    public ChangeFileStatusTests()
    {
        _folder = Folder.CreateRoot(FolderName.Create("Newsroom"), _owner, isPersonal: false);
        _folders.GetAsync(_folder.Id, Arg.Any<CancellationToken>()).Returns(_folder);

        _file = FileEntry.Create(
            _folder.Id, FileName.Create("Bản tin.wav"), _owner, null,
            new GroupId(Guid.NewGuid()), new CategoryId(Guid.NewGuid()), _new);
        _files.GetIncludingDeletedAsync(_file.Id, Arg.Any<CancellationToken>()).Returns(_file);

        _references.GetStatusAsync(_new, Arg.Any<CancellationToken>())
            .Returns(new Status(_new, "New", IsInitial: true));
        _references.GetStatusAsync(_archived, Arg.Any<CancellationToken>())
            .Returns(new Status(_archived, "Archived", IsInitial: false));
        _access.GetEffectiveRightsAsync(Arg.Any<UserId>(), Arg.Any<Folder>(), Arg.Any<CancellationToken>())
            .Returns(FolderAccessPolicy.FullRights);
    }

    private sealed class FakeTimeProvider(DateTimeOffset now) : TimeProvider
    {
        public override DateTimeOffset GetUtcNow() => now;
    }

    private ChangeFileStatusHandler Handler()
        => new(_files, _folders, _access, _references, _history, _uow, new FakeTimeProvider(Now));

    [Fact]
    public async Task Free_form_change_applies_and_records_previous_and_new()
    {
        FileHistoryEntry? appended = null;
        _history.AppendAsync(Arg.Do<FileHistoryEntry>(e => appended = e), Arg.Any<CancellationToken>())
            .Returns(Task.CompletedTask);

        var dto = await Handler().ExecuteAsync(
            new ChangeFileStatusCommand(_file.Id.Value, _archived.Value, _owner.Value), CancellationToken.None);

        // Any → any is allowed (free-form, clarified) — New straight to Archived here.
        dto.StatusId.Should().Be(_archived.Value);
        await _files.Received(1).UpdateMetadataAsync(_file, Arg.Any<CancellationToken>());
        await _uow.Received(1).SaveChangesAsync(Arg.Any<CancellationToken>());

        appended!.Kind.Should().Be(FileHistoryKind.StatusChanged);
        appended.ActorId.Should().Be(_owner);
        appended.OccurredAt.Should().Be(Now);
        using var detail = JsonDocument.Parse(appended.Detail);
        detail.RootElement.GetProperty("previousStatusId").GetGuid().Should().Be(_new.Value);
        detail.RootElement.GetProperty("newStatusId").GetGuid().Should().Be(_archived.Value);
    }

    [Fact]
    public async Task Unknown_status_is_refused_and_nothing_changes()
    {
        var unknown = Guid.NewGuid();

        await FluentActions.Awaiting(() => Handler().ExecuteAsync(
                new ChangeFileStatusCommand(_file.Id.Value, unknown, _owner.Value), CancellationToken.None))
            .Should().ThrowAsync<UnknownReferenceException>();
        await _files.DidNotReceive().UpdateMetadataAsync(Arg.Any<FileEntry>(), Arg.Any<CancellationToken>());
        await _history.DidNotReceive().AppendAsync(Arg.Any<FileHistoryEntry>(), Arg.Any<CancellationToken>());
    }

    [Fact]
    public async Task Same_status_is_a_no_op_with_no_history_entry()
    {
        var dto = await Handler().ExecuteAsync(
            new ChangeFileStatusCommand(_file.Id.Value, _new.Value, _owner.Value), CancellationToken.None);

        dto.StatusId.Should().Be(_new.Value);
        await _files.DidNotReceive().UpdateMetadataAsync(Arg.Any<FileEntry>(), Arg.Any<CancellationToken>());
        await _history.DidNotReceive().AppendAsync(Arg.Any<FileHistoryEntry>(), Arg.Any<CancellationToken>());
    }

    [Fact]
    public async Task Trashed_file_is_refused()
    {
        _file.MarkDeleted(Now);

        await FluentActions.Awaiting(() => Handler().ExecuteAsync(
                new ChangeFileStatusCommand(_file.Id.Value, _archived.Value, _owner.Value), CancellationToken.None))
            .Should().ThrowAsync<FileTrashedException>();
    }

    [Fact]
    public async Task Non_owner_without_write_right_is_denied()
    {
        var actor = UserId.New();
        _access.GetEffectiveRightsAsync(actor, _folder, Arg.Any<CancellationToken>())
            .Returns(new HashSet<AccessRight> { AccessRight.Browse, AccessRight.Read });

        await FluentActions.Awaiting(() => Handler().ExecuteAsync(
                new ChangeFileStatusCommand(_file.Id.Value, _archived.Value, actor.Value), CancellationToken.None))
            .Should().ThrowAsync<AccessDeniedException>();
        await _files.DidNotReceive().UpdateMetadataAsync(Arg.Any<FileEntry>(), Arg.Any<CancellationToken>());
    }
}
