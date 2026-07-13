using AudioMam.Application.Abstractions;
using AudioMam.Application.Catalog;
using AudioMam.Application.Catalog.AttachRecording;
using AudioMam.Application.Catalog.ImportFile;
using AudioMam.Domain.Catalog;
using AudioMam.Domain.Catalog.Ports;
using AudioMam.Domain.Catalog.ValueObjects;
using AudioMam.Domain.Identity;
using FluentAssertions;
using NSubstitute;
using NSubstitute.ExceptionExtensions;

namespace AudioMam.Tests.Application.Catalog;

/// <summary>
/// Sprint 19 (feature 027) T012 — AttachRecording orchestration with substituted ports: attaches
/// captured audio to an existing EMPTY file (the reserved destination, FR-011); write-right gate;
/// rejects a non-empty target (FR-013); staging discipline (no partial state on any failure) and
/// blob compensation on a failed commit — mirroring ImportFile. Written first (Principle VIII).
/// </summary>
public sealed class AttachRecordingTests
{
    private static readonly UserId Owner = new(Guid.NewGuid());
    private static readonly FolderId FolderId = new(Guid.NewGuid());
    private static readonly GroupId Group = new(Guid.NewGuid());
    private static readonly CategoryId Category = new(Guid.NewGuid());
    private static readonly StatusId Status = new(Guid.NewGuid());

    private readonly IFileEntryRepository _files = Substitute.For<IFileEntryRepository>();
    private readonly IFolderRepository _folders = Substitute.For<IFolderRepository>();
    private readonly IFolderAccessEvaluator _access = Substitute.For<IFolderAccessEvaluator>();
    private readonly IAudioFormatReader _formatReader = Substitute.For<IAudioFormatReader>();
    private readonly IMediaStore _store = Substitute.For<IMediaStore>();
    private readonly IFileMediaRepository _media = Substitute.For<IFileMediaRepository>();
    private readonly IUnitOfWork _uow = Substitute.For<IUnitOfWork>();

    private static readonly AudioFormatFacts WavFacts = new(
        MediaFormat.PcmWav, 3_000, 48_000, 1, 16, null, null);

    private AttachRecordingHandler Handler(long maxBytes = 2_147_483_648) => new(
        _files, _folders, _access, _formatReader, _store, _media, new MediaLimits(maxBytes), _uow);

    private static FileEntry EmptyEntry() =>
        FileEntry.Create(FolderId, FileName.Create("voiceover-take"), Owner, null, Group, Category, Status);

    private AttachRecordingCommand Command(Guid? fileId = null, Guid? actor = null) =>
        new(fileId ?? Guid.NewGuid(), actor ?? Owner.Value, "recording.wav", new MemoryStream([1, 2, 3]));

    private void SetupHappyPath(FileEntry file, long stagedLength = 288_044)
    {
        _files.GetAsync(file.Id, Arg.Any<CancellationToken>()).Returns(file);
        _store.StageAsync(Arg.Any<Stream>(), Arg.Any<long>(), Arg.Any<CancellationToken>())
            .Returns(new MediaStagingHandle("tok", stagedLength));
        _store.OpenStagedAsync(Arg.Any<MediaStagingHandle>(), Arg.Any<CancellationToken>())
            .Returns(_ => new MemoryStream([1, 2, 3]));
        _formatReader.ReadAsync(Arg.Any<Stream>(), Arg.Any<CancellationToken>()).Returns(WavFacts);
    }

    [Fact]
    public async Task Happy_path_attaches_media_to_the_empty_entry_and_persists_atomically()
    {
        var file = EmptyEntry();
        SetupHappyPath(file);

        var dto = await Handler().ExecuteAsync(Command(file.Id.Value), CancellationToken.None);

        dto.Media.Should().NotBeNull();
        dto.Media!.Format.Should().Be("pcm_wav");
        dto.Media.SizeBytes.Should().Be(288_044);
        dto.Media.SourceFileName.Should().Be("recording.wav");
        file.Media.Should().NotBeNull("the reserved entry is now media-bearing");

        await _media.Received(1).AddAsync(file.Id, Arg.Any<MediaInfo>(), Owner, Arg.Any<CancellationToken>());
        await _store.Received(1).CommitAsync(Arg.Any<MediaStagingHandle>(), file.Id, Arg.Any<CancellationToken>());
        await _uow.Received(1).SaveChangesAsync(Arg.Any<CancellationToken>());
        await _store.DidNotReceive().DiscardAsync(Arg.Any<MediaStagingHandle>());
    }

    [Fact]
    public async Task Missing_file_is_not_found()
    {
        _files.GetAsync(Arg.Any<FileId>(), Arg.Any<CancellationToken>()).Returns((FileEntry?)null);

        var act = () => Handler().ExecuteAsync(Command(), CancellationToken.None);

        await act.Should().ThrowAsync<FileEntryNotFoundException>();
        await _store.DidNotReceive().StageAsync(Arg.Any<Stream>(), Arg.Any<long>(), Arg.Any<CancellationToken>());
    }

    [Fact]
    public async Task A_non_empty_target_is_rejected_before_staging()
    {
        var file = FileEntry.CreateImported(
            FolderId, FileName.Create("has-media"), Owner, null, Group, Category, Status,
            MediaInfo.Create(MediaFormat.PcmWav, 1_000, 48_000, 1, 16, null, 100, "x.wav"));
        _files.GetAsync(file.Id, Arg.Any<CancellationToken>()).Returns(file);

        var act = () => Handler().ExecuteAsync(Command(file.Id.Value), CancellationToken.None);

        await act.Should().ThrowAsync<FileAlreadyHasMediaException>("a non-empty target is never overwritten (FR-013)");
        await _store.DidNotReceive().StageAsync(Arg.Any<Stream>(), Arg.Any<long>(), Arg.Any<CancellationToken>());
    }

    [Fact]
    public async Task A_non_owner_without_write_right_is_denied_before_staging()
    {
        var file = EmptyEntry();
        var folder = Folder.CreateRoot(FolderName.Create("Nhạc"), Owner, isPersonal: false);
        _files.GetAsync(file.Id, Arg.Any<CancellationToken>()).Returns(file);
        _folders.GetAsync(file.FolderId, Arg.Any<CancellationToken>()).Returns(folder);
        _access.GetEffectiveRightsAsync(Arg.Any<UserId>(), folder, Arg.Any<CancellationToken>())
            .Returns(new HashSet<AccessRight> { AccessRight.Browse, AccessRight.Read });

        var act = () => Handler().ExecuteAsync(Command(file.Id.Value, actor: Guid.NewGuid()), CancellationToken.None);

        await act.Should().ThrowAsync<AccessDeniedException>();
        await _store.DidNotReceive().StageAsync(Arg.Any<Stream>(), Arg.Any<long>(), Arg.Any<CancellationToken>());
    }

    [Fact]
    public async Task Unreadable_content_discards_the_staging_and_persists_nothing()
    {
        var file = EmptyEntry();
        SetupHappyPath(file);
        _formatReader.ReadAsync(Arg.Any<Stream>(), Arg.Any<CancellationToken>())
            .ThrowsAsync(new UnsupportedMediaFormatException());

        var act = () => Handler().ExecuteAsync(Command(file.Id.Value), CancellationToken.None);

        await act.Should().ThrowAsync<UnsupportedMediaFormatException>();
        await _store.Received(1).DiscardAsync(Arg.Any<MediaStagingHandle>());
        await _media.DidNotReceive().AddAsync(Arg.Any<FileId>(), Arg.Any<MediaInfo>(), Arg.Any<UserId>(), Arg.Any<CancellationToken>());
        await _uow.DidNotReceive().SaveChangesAsync(Arg.Any<CancellationToken>());
    }

    [Fact]
    public async Task Failed_commit_compensates_the_already_moved_blob()
    {
        var file = EmptyEntry();
        SetupHappyPath(file);
        _uow.SaveChangesAsync(Arg.Any<CancellationToken>()).ThrowsAsync(new InvalidOperationException("boom"));

        var act = () => Handler().ExecuteAsync(Command(file.Id.Value), CancellationToken.None);

        await act.Should().ThrowAsync<InvalidOperationException>();
        await _store.Received(1).DeleteAsync(file.Id, Arg.Any<CancellationToken>());
    }

    [Fact]
    public async Task Oversized_uploads_surface_the_too_large_rejection()
    {
        var file = EmptyEntry();
        SetupHappyPath(file);
        _store.StageAsync(Arg.Any<Stream>(), Arg.Any<long>(), Arg.Any<CancellationToken>())
            .ThrowsAsync(new MediaTooLargeException(100));

        var act = () => Handler(maxBytes: 100).ExecuteAsync(Command(file.Id.Value), CancellationToken.None);

        await act.Should().ThrowAsync<MediaTooLargeException>();
        await _media.DidNotReceive().AddAsync(Arg.Any<FileId>(), Arg.Any<MediaInfo>(), Arg.Any<UserId>(), Arg.Any<CancellationToken>());
    }
}
