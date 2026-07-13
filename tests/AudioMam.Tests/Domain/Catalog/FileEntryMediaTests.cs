using AudioMam.Domain.Catalog;
using AudioMam.Domain.Catalog.ValueObjects;
using AudioMam.Domain.Identity;
using FluentAssertions;

namespace AudioMam.Tests.Domain.Catalog;

/// <summary>
/// Sprint 9 T007 — FileEntry media extension: media is set at import-time birth (CreateImported),
/// absent on explicitly created entries (named empty file), immutable afterwards, and survives
/// rehydration (data-model.md). Written first (Principle VIII).
/// </summary>
public sealed class FileEntryMediaTests
{
    private static readonly FolderId Folder = new(Guid.NewGuid());
    private static readonly UserId Owner = new(Guid.NewGuid());
    private static readonly GroupId Group = new(Guid.NewGuid());
    private static readonly CategoryId Category = new(Guid.NewGuid());
    private static readonly StatusId Status = new(Guid.NewGuid());

    private static MediaInfo SampleMedia() => MediaInfo.Create(
        MediaFormat.Bwf, 5_000, 48_000, 2, bitDepth: 16, bitRateKbps: null,
        sizeBytes: 960_654, sourceFileName: "sample-bwf.wav");

    [Fact]
    public void Create_produces_an_entry_without_media()
    {
        var entry = FileEntry.Create(Folder, FileName.Create("Ghi âm sáng thứ hai"), Owner, null, Group, Category, Status);

        entry.Media.Should().BeNull("a named empty file has no audio yet (FR-017)");
    }

    [Fact]
    public void CreateImported_sets_media_at_birth_with_the_same_defaulting_shape_as_Create()
    {
        var media = SampleMedia();
        var entry = FileEntry.CreateImported(
            Folder, FileName.Create("sample-bwf"), Owner, FileTitle.Create("Mẫu âm thanh"),
            Group, Category, Status, media);

        entry.Media.Should().Be(media);
        entry.FolderId.Should().Be(Folder);
        entry.OwnerId.Should().Be(Owner);
        entry.IsDeleted.Should().BeFalse();
    }

    [Fact]
    public void Media_is_set_at_import_birth_and_only_the_guarded_recording_attach_mutates_it()
    {
        // Since Sprint 19 the one media mutation path is the guarded recording attach (FR-011);
        // there is no public setter and no other Media-mutating method.
        typeof(FileEntry).GetProperty(nameof(FileEntry.Media))!.SetMethod!.IsPublic
            .Should().BeFalse("Media has only a private setter, mutated solely via AttachRecordedMedia");
        typeof(FileEntry).GetMethods()
            .Where(m => m.Name.Contains("Media", StringComparison.Ordinal) && m.Name != "get_Media")
            .Select(m => m.Name)
            .Should().BeEquivalentTo([nameof(FileEntry.AttachRecordedMedia)]);
    }

    [Fact]
    public void Reconstitute_round_trips_media()
    {
        var media = SampleMedia();
        var id = FileId.New();

        var rehydrated = FileEntry.Reconstitute(
            id, Folder, FileName.Create("sample-bwf"), null, Owner, Group, Category, Status,
            isDeleted: false, deletedAt: null, media: media);

        rehydrated.Media.Should().Be(media);
    }

    [Fact]
    public void Reconstitute_without_media_yields_an_empty_entry()
    {
        var rehydrated = FileEntry.Reconstitute(
            FileId.New(), Folder, FileName.Create("empty"), null, Owner, Group, Category, Status,
            isDeleted: false, deletedAt: null, media: null);

        rehydrated.Media.Should().BeNull();
    }

    [Fact]
    public void Soft_delete_cascade_still_works_on_media_bearing_entries()
    {
        var entry = FileEntry.CreateImported(
            Folder, FileName.Create("sample-pcm"), Owner, null, Group, Category, Status, SampleMedia());
        var now = DateTimeOffset.UtcNow;

        entry.MarkDeleted(now);

        entry.IsDeleted.Should().BeTrue();
        entry.DeletedAt.Should().Be(now);
        entry.Media.Should().NotBeNull("blob retention follows the entry's recoverable soft delete");
    }
}
