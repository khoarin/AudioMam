using AudioMam.Application.Abstractions;
using AudioMam.Application.Catalog;
using AudioMam.Application.Catalog.ImportFile;
using AudioMam.Application.Catalog.SaveRenderedEdit;
using AudioMam.Domain.Catalog;
using AudioMam.Domain.Catalog.Ports;
using AudioMam.Domain.Catalog.ValueObjects;
using AudioMam.Domain.Identity;
using FluentAssertions;
using NSubstitute;
using NSubstitute.ExceptionExtensions;

namespace AudioMam.Tests.Application.Catalog;

/// <summary>
/// Sprint 22 US3 (T035) — SaveRenderedEdit orchestration with substituted ports: write-permission
/// refusal BEFORE staging (FR-009); the PCM path stores the client master AS-IS (no transcode);
/// the BWF path routes the staged master through the existing transcoder (FR-008/research §5);
/// auto-uniquified name + Created history like import; blob compensation when the commit fails.
/// Written first (Principle VIII).
/// </summary>
public sealed class SaveRenderedEditTests
{
    private static readonly UserId Owner = new(Guid.NewGuid());
    private static readonly GroupId PrimaryGroup = new(Guid.NewGuid());
    private static readonly CategoryId DefaultCategory = new(Guid.NewGuid());
    private static readonly StatusId InitialStatus = new(Guid.NewGuid());

    private readonly Folder _folder = Folder.CreateRoot(FolderName.Create("Bản dựng"), Owner, isPersonal: false);

    private readonly IFolderRepository _folders = Substitute.For<IFolderRepository>();
    private readonly IFileEntryRepository _files = Substitute.For<IFileEntryRepository>();
    private readonly IFileMediaRepository _media = Substitute.For<IFileMediaRepository>();
    private readonly IReferenceDataReader _references = Substitute.For<IReferenceDataReader>();
    private readonly IFolderAccessEvaluator _access = Substitute.For<IFolderAccessEvaluator>();
    private readonly IAudioFormatReader _formatReader = Substitute.For<IAudioFormatReader>();
    private readonly IAudioTranscoder _transcoder = Substitute.For<IAudioTranscoder>();
    private readonly IMediaStore _store = Substitute.For<IMediaStore>();
    private readonly IFileHistoryRepository _history = Substitute.For<IFileHistoryRepository>();
    private readonly IUnitOfWork _uow = Substitute.For<IUnitOfWork>();

    private static readonly AudioFormatFacts PcmFacts = new(
        MediaFormat.PcmWav, 5_000, 48_000, 2, 16, null, null);

    private static readonly AudioFormatFacts BwfFacts = new(
        MediaFormat.Bwf, 5_000, 48_000, 2, 16, null, null);

    private SaveRenderedEditHandler Handler() => new(
        _folders, _files, _media, _references, _access, _formatReader, _transcoder, _store,
        new MediaLimits(2_147_483_648), _history, _uow, TimeProvider.System);

    private SaveRenderedEditCommand Command(string format = "pcm_wav", string name = "render") =>
        new(_folder.Id.Value, Owner.Value, name, format, new MemoryStream([1, 2, 3]));

    private void SetupHappyPath(AudioFormatFacts facts)
    {
        _folders.GetAsync(_folder.Id, Arg.Any<CancellationToken>()).Returns(_folder);
        _access.GetEffectiveRightsAsync(Owner, _folder, Arg.Any<CancellationToken>())
            .Returns(new HashSet<AccessRight>
                { AccessRight.Browse, AccessRight.Read, AccessRight.Write, AccessRight.Delete });
        _store.StageAsync(Arg.Any<Stream>(), Arg.Any<long>(), Arg.Any<CancellationToken>())
            .Returns(new MediaStagingHandle("tok", 960_654), new MediaStagingHandle("tok-2", 990_000));
        _store.OpenStagedAsync(Arg.Any<MediaStagingHandle>(), Arg.Any<CancellationToken>())
            .Returns(_ => new MemoryStream([1, 2, 3]));
        _formatReader.ReadAsync(Arg.Any<Stream>(), Arg.Any<CancellationToken>()).Returns(facts);
        _transcoder.TranscodeAsync(Arg.Any<Stream>(), Arg.Any<MediaFormat>(), Arg.Any<TranscodeFormat>(), Arg.Any<CancellationToken>())
            .Returns(new TranscodedAudio(new MemoryStream([9, 9]), "audio/wav", "wav"));
        _references.GetPrimaryGroupAsync(Owner, Arg.Any<CancellationToken>()).Returns(PrimaryGroup);
        _references.GetDefaultCategoryAsync(Arg.Any<CancellationToken>()).Returns(DefaultCategory);
        _references.GetInitialStatusAsync(Arg.Any<CancellationToken>()).Returns(InitialStatus);
        _files.ExistsShownNameAsync(Arg.Any<FolderId>(), Arg.Any<string>(), Arg.Any<CancellationToken>())
            .Returns(false);
    }

    [Fact]
    public async Task Pcm_path_stores_the_master_as_is_without_transcoding()
    {
        SetupHappyPath(PcmFacts);

        var dto = await Handler().ExecuteAsync(Command("pcm_wav"), CancellationToken.None);

        dto.Name.Should().Be("render");
        dto.Media.Should().NotBeNull();
        dto.Media!.Format.Should().Be("pcm_wav");
        await _transcoder.DidNotReceive().TranscodeAsync(
            Arg.Any<Stream>(), Arg.Any<MediaFormat>(), Arg.Any<TranscodeFormat>(), Arg.Any<CancellationToken>());
        await _files.Received(1).AddAsync(Arg.Any<FileEntry>(), Arg.Any<CancellationToken>());
        await _history.Received(1).AppendAsync(
            Arg.Is<FileHistoryEntry>(h => h.Kind == FileHistoryKind.Created), Arg.Any<CancellationToken>());
        await _store.Received(1).CommitAsync(Arg.Any<MediaStagingHandle>(), Arg.Any<FileId>(), Arg.Any<CancellationToken>());
        await _uow.Received(1).SaveChangesAsync(Arg.Any<CancellationToken>());
    }

    [Fact]
    public async Task Bwf_path_transcodes_the_staged_master_via_the_existing_transcoder()
    {
        SetupHappyPath(BwfFacts);

        var dto = await Handler().ExecuteAsync(Command("bwf"), CancellationToken.None);

        await _transcoder.Received(1).TranscodeAsync(
            Arg.Any<Stream>(), MediaFormat.PcmWav, TranscodeFormat.BroadcastWav, Arg.Any<CancellationToken>());
        // The rendition is re-staged (second StageAsync) and becomes the stored blob; the PCM
        // master's staging is discarded.
        await _store.Received(2).StageAsync(Arg.Any<Stream>(), Arg.Any<long>(), Arg.Any<CancellationToken>());
        await _store.Received(1).DiscardAsync(Arg.Is<MediaStagingHandle>(h => h.Token == "tok"));
        dto.Media!.Format.Should().Be("bwf");
    }

    [Fact]
    public async Task A_folder_without_write_permission_is_refused_before_staging()
    {
        _folders.GetAsync(_folder.Id, Arg.Any<CancellationToken>()).Returns(_folder);
        _access.GetEffectiveRightsAsync(Owner, _folder, Arg.Any<CancellationToken>())
            .Returns(new HashSet<AccessRight> { AccessRight.Browse, AccessRight.Read });

        var act = () => Handler().ExecuteAsync(Command(), CancellationToken.None);

        await act.Should().ThrowAsync<AccessDeniedException>();
        await _store.DidNotReceive().StageAsync(Arg.Any<Stream>(), Arg.Any<long>(), Arg.Any<CancellationToken>());
    }

    [Fact]
    public async Task An_unknown_format_token_is_refused_before_staging()
    {
        SetupHappyPath(PcmFacts);

        var act = () => Handler().ExecuteAsync(Command("mp3"), CancellationToken.None);

        await act.Should().ThrowAsync<UnsupportedMediaFormatException>();
        await _store.DidNotReceive().StageAsync(Arg.Any<Stream>(), Arg.Any<long>(), Arg.Any<CancellationToken>());
    }

    [Fact]
    public async Task A_colliding_name_is_auto_uniquified_like_import()
    {
        SetupHappyPath(PcmFacts);
        _files.ExistsShownNameAsync(Arg.Any<FolderId>(), Arg.Any<string>(), Arg.Any<CancellationToken>())
            .Returns(true, false);

        var dto = await Handler().ExecuteAsync(Command("pcm_wav", "render"), CancellationToken.None);

        dto.Name.Should().Be("render (2)");
    }

    [Fact]
    public async Task A_failed_transaction_removes_the_promoted_blob()
    {
        SetupHappyPath(PcmFacts);
        _uow.SaveChangesAsync(Arg.Any<CancellationToken>()).ThrowsAsync(new InvalidOperationException("db down"));

        var act = () => Handler().ExecuteAsync(Command(), CancellationToken.None);

        await act.Should().ThrowAsync<InvalidOperationException>();
        await _store.Received(1).DeleteAsync(Arg.Any<FileId>(), Arg.Any<CancellationToken>());
        await _store.Received(1).DiscardAsync(Arg.Any<MediaStagingHandle>());
    }
}
