using AudioMam.Application.Abstractions;
using AudioMam.Application.Catalog;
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
/// Sprint 9 T028 (US2) — ImportFile orchestration with substituted ports: permission gates,
/// staging discipline (no partial state on any failure, FR-012), defaults + bext-title fallback
/// (FR-008/FR-009), auto-uniquify incl. the race-retry path and the 100-attempt bound, and blob
/// compensation when the transaction commit fails. Written first (Principle VIII).
/// </summary>
public sealed class ImportFileTests
{
    private static readonly UserId Owner = new(Guid.NewGuid());
    private static readonly GroupId PrimaryGroup = new(Guid.NewGuid());
    private static readonly CategoryId DefaultCategory = new(Guid.NewGuid());
    private static readonly StatusId InitialStatus = new(Guid.NewGuid());

    private readonly Folder _folder = Folder.CreateRoot(FolderName.Create("Nhạc"), Owner, isPersonal: false);

    private readonly IFolderRepository _folders = Substitute.For<IFolderRepository>();
    private readonly IFileEntryRepository _files = Substitute.For<IFileEntryRepository>();
    private readonly IFileMediaRepository _media = Substitute.For<IFileMediaRepository>();
    private readonly IReferenceDataReader _references = Substitute.For<IReferenceDataReader>();
    private readonly IFolderAccessEvaluator _access = Substitute.For<IFolderAccessEvaluator>();
    private readonly IAudioFormatReader _formatReader = Substitute.For<IAudioFormatReader>();
    private readonly IMediaStore _store = Substitute.For<IMediaStore>();
    private readonly IFileHistoryRepository _history = Substitute.For<IFileHistoryRepository>();
    private readonly IUnitOfWork _uow = Substitute.For<IUnitOfWork>();

    private static readonly AudioFormatFacts BwfFacts = new(
        MediaFormat.Bwf, 5_000, 48_000, 2, 16, null, "Mẫu âm thanh BWF");

    private static readonly AudioFormatFacts PcmFacts = new(
        MediaFormat.PcmWav, 5_000, 48_000, 2, 16, null, null);

    private ImportFileHandler Handler(long maxBytes = 2_147_483_648) => new(
        _folders, _files, _media, _references, _access, _formatReader, _store,
        new MediaLimits(maxBytes), _history, _uow, TimeProvider.System);

    private ImportFileCommand Command(string sourceName = "sample-bwf.wav") =>
        new(_folder.Id.Value, Owner.Value, sourceName, new MemoryStream([1, 2, 3]));

    private void SetupHappyPath(AudioFormatFacts facts, long stagedLength = 960_654)
    {
        _folders.GetAsync(_folder.Id, Arg.Any<CancellationToken>()).Returns(_folder);
        _access.GetEffectiveRightsAsync(Owner, _folder, Arg.Any<CancellationToken>())
            .Returns(new HashSet<AccessRight>
                { AccessRight.Browse, AccessRight.Read, AccessRight.Write, AccessRight.Delete });
        _store.StageAsync(Arg.Any<Stream>(), Arg.Any<long>(), Arg.Any<CancellationToken>())
            .Returns(new MediaStagingHandle("tok", stagedLength));
        _store.OpenStagedAsync(Arg.Any<MediaStagingHandle>(), Arg.Any<CancellationToken>())
            .Returns(_ => new MemoryStream([1, 2, 3]));
        _formatReader.ReadAsync(Arg.Any<Stream>(), Arg.Any<CancellationToken>()).Returns(facts);
        _references.GetPrimaryGroupAsync(Owner, Arg.Any<CancellationToken>()).Returns(PrimaryGroup);
        _references.GetDefaultCategoryAsync(Arg.Any<CancellationToken>()).Returns(DefaultCategory);
        _references.GetInitialStatusAsync(Arg.Any<CancellationToken>()).Returns(InitialStatus);
        _files.ExistsShownNameAsync(Arg.Any<FolderId>(), Arg.Any<string>(), Arg.Any<CancellationToken>())
            .Returns(false);
    }

    [Fact]
    public async Task Happy_path_creates_the_entry_with_media_defaults_and_bext_title()
    {
        SetupHappyPath(BwfFacts);

        var dto = await Handler().ExecuteAsync(Command(), CancellationToken.None);

        dto.Name.Should().Be("sample-bwf.wav", "the entry is named after the source file (FR-009)");
        dto.Title.Should().Be("Mẫu âm thanh BWF", "the bext Description is the default title (FR-008)");
        dto.GroupId.Should().Be(PrimaryGroup.Value);
        dto.CategoryId.Should().Be(DefaultCategory.Value);
        dto.StatusId.Should().Be(InitialStatus.Value);
        dto.Media.Should().NotBeNull();
        dto.Media!.Format.Should().Be("bwf");
        dto.Media.SizeBytes.Should().Be(960_654);
        dto.Media.SourceFileName.Should().Be("sample-bwf.wav");

        await _files.Received(1).AddAsync(Arg.Any<FileEntry>(), Arg.Any<CancellationToken>());
        await _media.Received(1).AddAsync(Arg.Any<FileId>(), Arg.Any<MediaInfo>(), Owner, Arg.Any<CancellationToken>());
        await _store.Received(1).CommitAsync(Arg.Any<MediaStagingHandle>(), Arg.Any<FileId>(), Arg.Any<CancellationToken>());
        await _uow.Received(1).SaveChangesAsync(Arg.Any<CancellationToken>());
        await _store.DidNotReceive().DiscardAsync(Arg.Any<MediaStagingHandle>());
    }

    [Fact]
    public async Task Pcm_without_embedded_description_gets_no_title()
    {
        SetupHappyPath(PcmFacts, stagedLength: 960_044);

        var dto = await Handler().ExecuteAsync(Command("sample-pcm.wav"), CancellationToken.None);

        dto.Title.Should().BeNull();
        dto.Media!.Format.Should().Be("pcm_wav");
    }

    [Fact]
    public async Task Missing_write_right_denies_before_anything_is_staged()
    {
        _folders.GetAsync(_folder.Id, Arg.Any<CancellationToken>()).Returns(_folder);
        _access.GetEffectiveRightsAsync(Owner, _folder, Arg.Any<CancellationToken>())
            .Returns(new HashSet<AccessRight> { AccessRight.Browse, AccessRight.Read });

        var act = () => Handler().ExecuteAsync(Command(), CancellationToken.None);

        await act.Should().ThrowAsync<AccessDeniedException>();
        await _store.DidNotReceive().StageAsync(Arg.Any<Stream>(), Arg.Any<long>(), Arg.Any<CancellationToken>());
    }

    [Fact]
    public async Task Unreadable_content_discards_the_staging_and_persists_nothing()
    {
        SetupHappyPath(PcmFacts);
        _formatReader.ReadAsync(Arg.Any<Stream>(), Arg.Any<CancellationToken>())
            .ThrowsAsync(new UnsupportedMediaFormatException());

        var act = () => Handler().ExecuteAsync(Command(), CancellationToken.None);

        await act.Should().ThrowAsync<UnsupportedMediaFormatException>();
        await _store.Received(1).DiscardAsync(Arg.Any<MediaStagingHandle>());
        await _files.DidNotReceive().AddAsync(Arg.Any<FileEntry>(), Arg.Any<CancellationToken>());
        await _store.DidNotReceive().CommitAsync(Arg.Any<MediaStagingHandle>(), Arg.Any<FileId>(), Arg.Any<CancellationToken>());
        await _uow.DidNotReceive().SaveChangesAsync(Arg.Any<CancellationToken>());
    }

    [Fact]
    public async Task Colliding_names_are_uniquified_with_a_numbered_suffix()
    {
        SetupHappyPath(PcmFacts);
        var baseKey = FileName.Create("sample-pcm.wav").ComparisonKey;
        var secondKey = FileName.Create("sample-pcm.wav (2)").ComparisonKey;
        _files.ExistsShownNameAsync(_folder.Id, baseKey, Arg.Any<CancellationToken>()).Returns(true);
        _files.ExistsShownNameAsync(_folder.Id, secondKey, Arg.Any<CancellationToken>()).Returns(true);

        var dto = await Handler().ExecuteAsync(Command("sample-pcm.wav"), CancellationToken.None);

        dto.Name.Should().Be("sample-pcm.wav (3)", "import never fails on collision (clarified FR-009)");
    }

    [Fact]
    public async Task A_concurrent_race_loser_retries_with_the_next_suffix()
    {
        SetupHappyPath(PcmFacts);
        var calls = 0;
        _files.AddAsync(Arg.Any<FileEntry>(), Arg.Any<CancellationToken>())
            .Returns(_ => ++calls == 1 ? Task.FromException(new DuplicateFileNameException("sample-pcm.wav")) : Task.CompletedTask);

        var dto = await Handler().ExecuteAsync(Command("sample-pcm.wav"), CancellationToken.None);

        dto.Name.Should().Be("sample-pcm.wav (2)", "the DB unique index is the arbiter; losers retry (research §8)");
        await _files.Received(2).AddAsync(Arg.Any<FileEntry>(), Arg.Any<CancellationToken>());
    }

    [Fact]
    public async Task Uniquification_is_bounded_at_100_attempts()
    {
        SetupHappyPath(PcmFacts);
        _files.ExistsShownNameAsync(Arg.Any<FolderId>(), Arg.Any<string>(), Arg.Any<CancellationToken>())
            .Returns(true);

        var act = () => Handler().ExecuteAsync(Command(), CancellationToken.None);

        await act.Should().ThrowAsync<MediaNameExhaustedException>();
        await _store.Received(1).DiscardAsync(Arg.Any<MediaStagingHandle>());
        await _uow.DidNotReceive().SaveChangesAsync(Arg.Any<CancellationToken>());
    }

    [Fact]
    public async Task Failed_transaction_commit_compensates_the_already_moved_blob()
    {
        SetupHappyPath(PcmFacts);
        _uow.SaveChangesAsync(Arg.Any<CancellationToken>()).ThrowsAsync(new InvalidOperationException("boom"));

        var act = () => Handler().ExecuteAsync(Command(), CancellationToken.None);

        await act.Should().ThrowAsync<InvalidOperationException>();
        await _store.Received(1).DeleteAsync(Arg.Any<FileId>(), Arg.Any<CancellationToken>());
    }

    [Fact]
    public async Task Oversized_uploads_surface_the_too_large_rejection()
    {
        SetupHappyPath(PcmFacts);
        _store.StageAsync(Arg.Any<Stream>(), Arg.Any<long>(), Arg.Any<CancellationToken>())
            .ThrowsAsync(new MediaTooLargeException(100));

        var act = () => Handler(maxBytes: 100).ExecuteAsync(Command(), CancellationToken.None);

        await act.Should().ThrowAsync<MediaTooLargeException>();
        await _files.DidNotReceive().AddAsync(Arg.Any<FileEntry>(), Arg.Any<CancellationToken>());
    }
}
