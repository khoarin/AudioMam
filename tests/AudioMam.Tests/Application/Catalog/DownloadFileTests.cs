using AudioMam.Application.Abstractions;
using AudioMam.Application.Catalog;
using AudioMam.Application.Catalog.DownloadFile;
using AudioMam.Domain.Catalog;
using AudioMam.Domain.Catalog.Ports;
using AudioMam.Domain.Catalog.ValueObjects;
using AudioMam.Domain.Identity;
using FluentAssertions;
using NSubstitute;
using Xunit;

namespace AudioMam.Tests.Application.Catalog;

/// <summary>
/// Sprint 12 T009 — download orchestration with substituted ports (feature 019 US1): live +
/// read-right resolution (reusing the preview pattern), no-media / trashed refusals, and the
/// ORIGINAL-format serving with a Vietnamese-safe suggested filename. The download is byte-faithful
/// (no transcode) and not audited — the handler has no transcoder or history dependency. Written
/// first (Principle VIII).
/// </summary>
public class DownloadFileTests
{
    private readonly IFileEntryRepository _files = Substitute.For<IFileEntryRepository>();
    private readonly IFolderRepository _folders = Substitute.For<IFolderRepository>();
    private readonly IFolderAccessEvaluator _access = Substitute.For<IFolderAccessEvaluator>();
    private readonly IMediaStore _mediaStore = Substitute.For<IMediaStore>();

    private readonly Folder _folder;
    private readonly UserId _owner = UserId.New();
    private readonly FileEntry _file;

    public DownloadFileTests()
    {
        _folder = Folder.CreateRoot(FolderName.Create("Newsroom"), _owner, isPersonal: false);
        _folders.GetAsync(_folder.Id, Arg.Any<CancellationToken>()).Returns(_folder);

        var media = MediaInfo.Create(MediaFormat.Bwf, 65000, 48000, 2, 16, null, 6_240_000, "goc.wav");
        _file = FileEntry.CreateImported(
            _folder.Id, FileName.Create("ban-tin.wav"), _owner, FileTitle.Create("Bản tin: buổi sáng"),
            new GroupId(Guid.NewGuid()), new CategoryId(Guid.NewGuid()), new StatusId(Guid.NewGuid()), media);
        _files.GetAsync(Arg.Any<FileId>(), Arg.Any<CancellationToken>()).Returns(_file);

        _mediaStore.OpenReadAsync(Arg.Any<FileId>(), Arg.Any<CancellationToken>())
            .Returns(new MediaBlob(new MemoryStream([1, 2, 3, 4]), 4));
    }

    private DownloadFileHandler Handler() => new(_files, _folders, _access, _mediaStore);

    private DownloadFileQuery Query(Guid? actor = null) => new(_file.Id.Value, actor ?? _owner.Value);

    [Fact]
    public async Task Owner_downloads_the_original_format_with_a_safe_vietnamese_filename()
    {
        var result = await Handler().ExecuteAsync(Query(), CancellationToken.None);

        result.ContentType.Should().Be("audio/wav"); // BWF is a WAV container — served unaltered
        result.SuggestedFileName.Should().Be("Bản tin_ buổi sáng.wav"); // ':' sanitized, diacritics kept
    }

    [Fact]
    public async Task Mpeg_layer_two_downloads_as_audio_mpeg_with_mp2_extension()
    {
        var mp2 = MediaInfo.Create(MediaFormat.Mpeg1Layer2, 65000, 48000, 2, null, 256, 2_080_000, "goc.mp2");
        var mp2File = FileEntry.CreateImported(
            _folder.Id, FileName.Create("tin.mp2"), _owner, FileTitle.Create("Bản tin"),
            new GroupId(Guid.NewGuid()), new CategoryId(Guid.NewGuid()), new StatusId(Guid.NewGuid()), mp2);
        _files.GetAsync(Arg.Any<FileId>(), Arg.Any<CancellationToken>()).Returns(mp2File);

        var result = await Handler().ExecuteAsync(new DownloadFileQuery(mp2File.Id.Value, _owner.Value), CancellationToken.None);

        result.ContentType.Should().Be("audio/mpeg");
        result.SuggestedFileName.Should().Be("Bản tin.mp2");
    }

    [Fact]
    public async Task Reader_with_read_right_may_download()
    {
        var reader = UserId.New();
        _access.GetEffectiveRightsAsync(reader, _folder, Arg.Any<CancellationToken>())
            .Returns(new HashSet<AccessRight> { AccessRight.Browse, AccessRight.Read });

        var act = async () => await Handler().ExecuteAsync(Query(reader.Value), CancellationToken.None);
        await act.Should().NotThrowAsync();
    }

    [Fact]
    public async Task Without_read_right_answers_not_found()
    {
        var stranger = UserId.New();
        _access.GetEffectiveRightsAsync(stranger, _folder, Arg.Any<CancellationToken>())
            .Returns(new HashSet<AccessRight>());

        var act = async () => await Handler().ExecuteAsync(Query(stranger.Value), CancellationToken.None);
        await act.Should().ThrowAsync<FileEntryNotFoundException>();
    }

    [Fact]
    public async Task Empty_entry_reports_no_media()
    {
        var empty = FileEntry.Create(
            _folder.Id, FileName.Create("empty.wav"), _owner, null,
            new GroupId(Guid.NewGuid()), new CategoryId(Guid.NewGuid()), new StatusId(Guid.NewGuid()));
        _files.GetAsync(Arg.Any<FileId>(), Arg.Any<CancellationToken>()).Returns(empty);

        var act = async () => await Handler().ExecuteAsync(new DownloadFileQuery(empty.Id.Value, _owner.Value), CancellationToken.None);
        await act.Should().ThrowAsync<NoMediaException>();
    }

    [Fact]
    public async Task Trashed_or_missing_entry_answers_not_found()
    {
        _files.GetAsync(Arg.Any<FileId>(), Arg.Any<CancellationToken>()).Returns((FileEntry?)null);

        var act = async () => await Handler().ExecuteAsync(Query(), CancellationToken.None);
        await act.Should().ThrowAsync<FileEntryNotFoundException>();
    }
}
