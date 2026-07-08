using AudioMam.Domain.Catalog;
using AudioMam.Domain.Catalog.ValueObjects;
using AudioMam.Domain.Identity;
using FluentAssertions;
using Xunit;

namespace AudioMam.Tests.Domain.Catalog;

/// <summary>
/// Sprint 10 T011/T021/T031/T040 — FileEntry lifecycle operations (feature 017). Rename touches
/// the name only (clarification: the title is not editable here); MoveTo re-parents while
/// preserving identity, metadata, and media; Restore clears the trashed state; CopyFrom spawns an
/// independent entry (title/group/category carried, initial status, actor owner, media per mode).
/// Written first (Principle VIII).
/// </summary>
public sealed class FileEntryOperationsTests
{
    private static readonly UserId Owner = new(Guid.NewGuid());
    private static readonly UserId Copier = new(Guid.NewGuid());
    private static readonly GroupId Group = new(Guid.NewGuid());
    private static readonly CategoryId Category = new(Guid.NewGuid());
    private static readonly StatusId Status = new(Guid.NewGuid());
    private static readonly StatusId InitialStatus = new(Guid.NewGuid());
    private static readonly DateTimeOffset Now = new(2026, 7, 7, 9, 0, 0, TimeSpan.Zero);

    private static FileEntry NewEntry(string name = "original.wav", string? title = "Bản tin", MediaInfo? media = null)
        => media is null
            ? FileEntry.Create(FolderId.New(), FileName.Create(name), Owner, FileTitle.Create(title), Group, Category, Status)
            : FileEntry.CreateImported(FolderId.New(), FileName.Create(name), Owner, FileTitle.Create(title), Group, Category, Status, media);

    private static MediaInfo SampleMedia() => MediaInfo.Create(
        MediaFormat.Bwf, 5_000, 48_000, 2, bitDepth: 24, bitRateKbps: null,
        sizeBytes: 1_440_044, sourceFileName: "sample-bwf.wav");

    // --- Rename (US1) ---

    [Fact]
    public void Rename_replaces_the_name_and_nothing_else()
    {
        var entry = NewEntry();
        var folder = entry.FolderId;

        entry.Rename(FileName.Create("Bản tin sáng.wav"));

        entry.Name.Value.Should().Be("Bản tin sáng.wav");
        entry.Title?.Value.Should().Be("Bản tin", "rename never edits the title (clarification)");
        entry.FolderId.Should().Be(folder);
        entry.OwnerId.Should().Be(Owner);
    }

    // --- Move (US2) ---

    [Fact]
    public void MoveTo_reparents_and_preserves_identity_metadata_and_media()
    {
        var entry = NewEntry(media: SampleMedia());
        var id = entry.Id;
        var target = FolderId.New();

        entry.MoveTo(target);

        entry.Id.Should().Be(id, "moving never changes identity");
        entry.FolderId.Should().Be(target);
        entry.Name.Value.Should().Be("original.wav");
        entry.Media.Should().Be(SampleMedia());
        entry.StatusId.Should().Be(Status);
    }

    // --- Restore (US3) ---

    [Fact]
    public void Restore_clears_the_trashed_state()
    {
        var entry = NewEntry();
        entry.MarkDeleted(Now);
        entry.IsDeleted.Should().BeTrue();

        entry.Restore();

        entry.IsDeleted.Should().BeFalse();
        entry.DeletedAt.Should().BeNull();
    }

    // --- Copy (US4) ---

    [Fact]
    public void CopyFrom_full_mode_spawns_an_independent_entry_with_initial_status_and_new_owner()
    {
        var source = NewEntry(media: SampleMedia());
        var target = FolderId.New();

        var copy = FileEntry.CopyFrom(source, target, FileName.Create("original (2).wav"), Copier, InitialStatus, includeMedia: true);

        copy.Id.Should().NotBe(source.Id);
        copy.FolderId.Should().Be(target);
        copy.Name.Value.Should().Be("original (2).wav");
        copy.Title.Should().Be(source.Title, "the title is carried (clarification)");
        copy.GroupId.Should().Be(Group);
        copy.CategoryId.Should().Be(Category);
        copy.StatusId.Should().Be(InitialStatus, "a copy is a new asset that has not been through any workflow");
        copy.OwnerId.Should().Be(Copier, "the copying user owns the copy");
        copy.Media.Should().Be(source.Media);
        copy.IsDeleted.Should().BeFalse();
    }

    [Fact]
    public void CopyFrom_metadata_only_mode_carries_no_media()
    {
        var source = NewEntry(media: SampleMedia());

        var copy = FileEntry.CopyFrom(source, FolderId.New(), FileName.Create("empty (2).wav"), Copier, InitialStatus, includeMedia: false);

        copy.Media.Should().BeNull("a metadata-only copy is an empty entry");
    }

    [Fact]
    public void CopyFrom_full_mode_of_an_empty_source_yields_another_empty_entry()
    {
        var source = NewEntry(media: null);

        var copy = FileEntry.CopyFrom(source, FolderId.New(), FileName.Create("still-empty.wav"), Copier, InitialStatus, includeMedia: true);

        copy.Media.Should().BeNull("there is no audio to duplicate (spec edge case)");
    }
}
