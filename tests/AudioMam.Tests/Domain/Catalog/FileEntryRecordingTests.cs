using AudioMam.Domain;
using AudioMam.Domain.Catalog;
using AudioMam.Domain.Catalog.ValueObjects;
using AudioMam.Domain.Identity;
using FluentAssertions;

namespace AudioMam.Tests.Domain.Catalog;

/// <summary>
/// Sprint 19 (feature 027) T011 — FileEntry recording: attach recorded media to a previously-empty
/// entry (the reserved named empty file, FR-011). Guarded — media is set exactly once and never
/// overwritten; a trashed entry is rejected. Written first (Principle VIII).
/// </summary>
public sealed class FileEntryRecordingTests
{
    private static readonly FolderId Folder = new(Guid.NewGuid());
    private static readonly UserId Owner = new(Guid.NewGuid());
    private static readonly GroupId Group = new(Guid.NewGuid());
    private static readonly CategoryId Category = new(Guid.NewGuid());
    private static readonly StatusId Status = new(Guid.NewGuid());

    private static MediaInfo RecordedMedia() => MediaInfo.Create(
        MediaFormat.PcmWav, 3_000, 48_000, 1, bitDepth: 16, bitRateKbps: null,
        sizeBytes: 288_044, sourceFileName: "recording-2026-07-10.wav");

    private static FileEntry EmptyEntry() =>
        FileEntry.Create(Folder, FileName.Create("voiceover-take"), Owner, null, Group, Category, Status);

    [Fact]
    public void AttachRecordedMedia_sets_media_on_a_previously_empty_entry_once()
    {
        var entry = EmptyEntry();
        var media = RecordedMedia();

        entry.AttachRecordedMedia(media);

        entry.Media.Should().Be(media);
        entry.Name.Value.Should().Be("voiceover-take", "the reserved entry keeps its id/name/metadata");
    }

    [Fact]
    public void AttachRecordedMedia_rejects_an_entry_that_already_has_media()
    {
        var entry = FileEntry.CreateImported(
            Folder, FileName.Create("imported"), Owner, null, Group, Category, Status, RecordedMedia());

        var attach = () => entry.AttachRecordedMedia(RecordedMedia());

        attach.Should().Throw<DomainException>("recording never overwrites existing media (FR-013)");
    }

    [Fact]
    public void AttachRecordedMedia_rejects_a_trashed_entry()
    {
        var entry = EmptyEntry();
        entry.MarkDeleted(DateTimeOffset.UtcNow);

        var attach = () => entry.AttachRecordedMedia(RecordedMedia());

        attach.Should().Throw<DomainException>("a trashed entry cannot be edited until restored");
        entry.Media.Should().BeNull();
    }
}
