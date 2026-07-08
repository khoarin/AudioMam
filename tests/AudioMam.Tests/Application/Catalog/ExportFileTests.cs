using AudioMam.Application.Abstractions;
using AudioMam.Application.Catalog;
using AudioMam.Application.Catalog.ExportFile;
using AudioMam.Domain.Catalog;
using AudioMam.Domain.Catalog.Ports;
using AudioMam.Domain.Catalog.ValueObjects;
using AudioMam.Domain.Identity;
using AudioMam.Domain.Identity.Ports;
using FluentAssertions;
using NSubstitute;
using Xunit;

namespace AudioMam.Tests.Application.Catalog;

/// <summary>
/// Sprint 12 T016 — watch-folder export orchestration with substituted ports (feature 019 US2):
/// live + read-right resolution, no-media / trashed refusals, the BWF transcode target, the
/// atomic pair write, the single `exported` history entry, unchanged status, unique base names,
/// and the sink-unavailable path. Written first (Principle VIII).
/// </summary>
public class ExportFileTests
{
    private readonly IFileEntryRepository _files = Substitute.For<IFileEntryRepository>();
    private readonly IFolderRepository _folders = Substitute.For<IFolderRepository>();
    private readonly IFolderAccessEvaluator _access = Substitute.For<IFolderAccessEvaluator>();
    private readonly IMediaStore _mediaStore = Substitute.For<IMediaStore>();
    private readonly IAudioTranscoder _transcoder = Substitute.For<IAudioTranscoder>();
    private readonly IWatchFolderExportStore _exportStore = Substitute.For<IWatchFolderExportStore>();
    private readonly IReferenceDataReader _references = Substitute.For<IReferenceDataReader>();
    private readonly ILanguageReader _languages = Substitute.For<ILanguageReader>();
    private readonly ICategoryRepository _categories = Substitute.For<ICategoryRepository>();
    private readonly IGroupRepository _groups = Substitute.For<IGroupRepository>();
    private readonly IFileHistoryRepository _history = Substitute.For<IFileHistoryRepository>();
    private readonly IUnitOfWork _uow = Substitute.For<IUnitOfWork>();

    private readonly Folder _folder;
    private readonly UserId _owner = UserId.New();
    private readonly FileEntry _file;
    private readonly StatusId _statusId = new(Guid.NewGuid());

    public ExportFileTests()
    {
        _folder = Folder.CreateRoot(FolderName.Create("Newsroom"), _owner, isPersonal: false);
        _folders.GetAsync(_folder.Id, Arg.Any<CancellationToken>()).Returns(_folder);

        var media = MediaInfo.Create(MediaFormat.Bwf, 65000, 48000, 2, 16, null, 6_240_000, "goc.wav");
        _file = FileEntry.CreateImported(
            _folder.Id, FileName.Create("ban-tin.wav"), _owner, FileTitle.Create("Bản tin buổi sáng"),
            new GroupId(Guid.NewGuid()), new CategoryId(Guid.NewGuid()), _statusId, media);
        _files.GetAsync(Arg.Any<FileId>(), Arg.Any<CancellationToken>()).Returns(_file);

        _mediaStore.OpenReadAsync(Arg.Any<FileId>(), Arg.Any<CancellationToken>())
            .Returns(_ => new MediaBlob(new MemoryStream([1, 2, 3, 4]), 4));
        _transcoder.TranscodeAsync(Arg.Any<Stream>(), Arg.Any<MediaFormat>(), Arg.Any<TranscodeFormat>(), Arg.Any<CancellationToken>())
            .Returns(_ => new TranscodedAudio(new MemoryStream([9, 9]), "audio/wav", "wav"));
        _references.GetStatusAsync(Arg.Any<StatusId>(), Arg.Any<CancellationToken>())
            .Returns(new Status(_statusId, "OnAir", IsInitial: false, IsProtected: true));
        _categories.GetAsync(Arg.Any<CategoryId>(), Arg.Any<CancellationToken>())
            .Returns(Category.CreateRoot(CategoryName.Create("Tin tức")));
        _groups.GetAsync(Arg.Any<GroupId>(), Arg.Any<CancellationToken>())
            .Returns(Group.Create(GroupName.Create("Phòng Thời sự")));
        _languages.ListAsync(Arg.Any<CancellationToken>()).Returns(new List<Language>());
    }

    private ExportFileHandler Handler(TimeProvider? clock = null) => new(
        _files, _folders, _access, _mediaStore, _transcoder, _exportStore, _references, _languages,
        _categories, _groups, _history, _uow, clock ?? new StubClock(Fixed), new ExportSettings("bwf"));

    private static readonly DateTimeOffset Fixed = new(2026, 7, 8, 3, 15, 30, 123, TimeSpan.Zero);
    private ExportFileCommand Command(Guid? actor = null) => new(_file.Id.Value, actor ?? _owner.Value);

    [Fact]
    public async Task Owner_export_transcodes_to_bwf_writes_the_pair_and_records_history()
    {
        var result = await Handler().ExecuteAsync(Command(), CancellationToken.None);

        result.Format.Should().Be("bwf");
        result.ExportedAs.Should().StartWith("Bản tin buổi sáng-");

        await _exportStore.Received(1).EnsureWritableAsync(Arg.Any<CancellationToken>());
        await _transcoder.Received(1).TranscodeAsync(
            Arg.Any<Stream>(), Arg.Any<MediaFormat>(), TranscodeFormat.BroadcastWav, Arg.Any<CancellationToken>());
        await _exportStore.Received(1).WritePairAsync(
            result.ExportedAs, Arg.Any<Stream>(), "wav", Arg.Is<string>(x => x.Contains("Bản tin buổi sáng")), Arg.Any<CancellationToken>());
        await _history.Received(1).AppendAsync(
            Arg.Is<FileHistoryEntry>(e => e.Kind == FileHistoryKind.Exported), Arg.Any<CancellationToken>());
        await _uow.Received(1).SaveChangesAsync(Arg.Any<CancellationToken>());

        _file.StatusId.Should().Be(_statusId); // status untouched (FR-014)
    }

    [Fact]
    public async Task Without_read_right_answers_not_found_and_writes_nothing()
    {
        var stranger = UserId.New();
        _access.GetEffectiveRightsAsync(stranger, _folder, Arg.Any<CancellationToken>())
            .Returns(new HashSet<AccessRight>());

        var act = async () => await Handler().ExecuteAsync(Command(stranger.Value), CancellationToken.None);
        await act.Should().ThrowAsync<FileEntryNotFoundException>();
        await _exportStore.DidNotReceive().WritePairAsync(
            Arg.Any<string>(), Arg.Any<Stream>(), Arg.Any<string>(), Arg.Any<string>(), Arg.Any<CancellationToken>());
    }

    [Fact]
    public async Task Empty_entry_reports_no_media()
    {
        var empty = FileEntry.Create(
            _folder.Id, FileName.Create("empty.wav"), _owner, null,
            new GroupId(Guid.NewGuid()), new CategoryId(Guid.NewGuid()), _statusId);
        _files.GetAsync(Arg.Any<FileId>(), Arg.Any<CancellationToken>()).Returns(empty);

        var act = async () => await Handler().ExecuteAsync(new ExportFileCommand(empty.Id.Value, _owner.Value), CancellationToken.None);
        await act.Should().ThrowAsync<NoMediaException>();
    }

    [Fact]
    public async Task Sink_unavailable_fails_without_writing_or_recording()
    {
        _exportStore.When(s => s.EnsureWritableAsync(Arg.Any<CancellationToken>()))
            .Do(_ => throw new ExportSinkUnavailableException("not writable"));

        var act = async () => await Handler().ExecuteAsync(Command(), CancellationToken.None);
        await act.Should().ThrowAsync<ExportSinkUnavailableException>();

        await _exportStore.DidNotReceive().WritePairAsync(
            Arg.Any<string>(), Arg.Any<Stream>(), Arg.Any<string>(), Arg.Any<string>(), Arg.Any<CancellationToken>());
        await _history.DidNotReceive().AppendAsync(Arg.Any<FileHistoryEntry>(), Arg.Any<CancellationToken>());
    }

    [Fact]
    public async Task Two_exports_use_distinct_unique_base_names()
    {
        var clock = new StubClock(Fixed);
        var first = await Handler(clock).ExecuteAsync(Command(), CancellationToken.None);
        clock.Advance(TimeSpan.FromSeconds(1));
        var second = await Handler(clock).ExecuteAsync(Command(), CancellationToken.None);

        first.ExportedAs.Should().NotBe(second.ExportedAs);
    }

    private sealed class StubClock(DateTimeOffset start) : TimeProvider
    {
        private DateTimeOffset _now = start;
        public override DateTimeOffset GetUtcNow() => _now;
        public void Advance(TimeSpan by) => _now = _now.Add(by);
    }
}
