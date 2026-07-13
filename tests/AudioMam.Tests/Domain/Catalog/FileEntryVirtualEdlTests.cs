using AudioMam.Domain;
using AudioMam.Domain.Catalog;
using AudioMam.Domain.Catalog.ValueObjects;
using AudioMam.Domain.Identity;
using FluentAssertions;
using Xunit;

namespace AudioMam.Tests.Domain.Catalog;

/// <summary>
/// Sprint 22 US4 (T044) — the file-KIND concept: a virtual EDL file is a first-class catalog file
/// (kind=edl) that NEVER carries media; every pre-032 path stays kind=audio; a copy preserves the
/// kind (data-model §4.1); the Catalog-owned <see cref="EdlDocument"/> VO enforces the 32 KB /
/// well-formed-JSON rules; the new <c>edlUpdated</c> history kind round-trips its wire name.
/// </summary>
public class FileEntryVirtualEdlTests
{
    private static readonly UserId Owner = new(Guid.NewGuid());
    private static readonly GroupId Group = new(Guid.NewGuid());
    private static readonly CategoryId Category = new(Guid.NewGuid());
    private static readonly StatusId Status = new(Guid.NewGuid());
    private static readonly FolderId Folder = new(Guid.NewGuid());

    private static MediaInfo SomeMedia() =>
        MediaInfo.Create(MediaFormat.PcmWav, 1_000, 48_000, 2, 16, null, 100, "a.wav");

    [Fact]
    public void CreateVirtualEdl_yields_a_media_less_edl_kind_entry()
    {
        var file = FileEntry.CreateVirtualEdl(Folder, FileName.Create("dự án"), Owner, null, Group, Category, Status);

        file.Kind.Should().Be(FileKind.Edl);
        file.Media.Should().BeNull();
    }

    [Fact]
    public void Every_pre_032_creation_path_stays_audio()
    {
        FileEntry.Create(Folder, FileName.Create("empty"), Owner, null, Group, Category, Status)
            .Kind.Should().Be(FileKind.Audio);
        FileEntry.CreateImported(Folder, FileName.Create("imported"), Owner, null, Group, Category, Status, SomeMedia())
            .Kind.Should().Be(FileKind.Audio);
    }

    [Fact]
    public void An_edl_file_refuses_recorded_media()
    {
        var file = FileEntry.CreateVirtualEdl(Folder, FileName.Create("edl"), Owner, null, Group, Category, Status);
        var act = () => file.AttachRecordedMedia(SomeMedia());
        act.Should().Throw<DomainException>();
    }

    [Fact]
    public void A_copy_preserves_the_edl_kind()
    {
        var source = FileEntry.CreateVirtualEdl(Folder, FileName.Create("edl"), Owner, null, Group, Category, Status);
        var copy = FileEntry.CopyFrom(source, Folder, FileName.Create("edl (2)"), Owner, Status, includeMedia: false);
        copy.Kind.Should().Be(FileKind.Edl);
    }

    [Fact]
    public void FileKind_wire_names_round_trip()
    {
        FileKinds.FromWire(FileKinds.ToWire(FileKind.Edl)).Should().Be(FileKind.Edl);
        FileKinds.FromWire("audio").Should().Be(FileKind.Audio);
        var act = () => FileKinds.FromWire("bogus");
        act.Should().Throw<DomainException>();
    }

    [Fact]
    public void EdlDocument_enforces_well_formed_json_and_the_32KB_cap()
    {
        EdlDocument.Create("""{"version":7}""").Json.Should().Contain("version");
        FluentActions.Invoking(() => EdlDocument.Create("not json")).Should().Throw<DomainException>();
        FluentActions.Invoking(() => EdlDocument.Create(null)).Should().Throw<DomainException>();
        FluentActions.Invoking(() => EdlDocument.Create($$"""{"pad":"{{new string('x', EdlDocument.MaxBytes)}}"}"""))
            .Should().Throw<DomainException>();
    }

    [Fact]
    public void EdlUpdated_history_kind_round_trips_its_wire_name()
    {
        FileHistoryEntry.ToWire(FileHistoryKind.EdlUpdated).Should().Be("edlUpdated");
        FileHistoryEntry.FromWire("edlUpdated").Should().Be(FileHistoryKind.EdlUpdated);
        var entry = FileHistoryEntry.EdlUpdated(new FileId(Guid.NewGuid()), Owner, DateTimeOffset.UtcNow);
        entry.Kind.Should().Be(FileHistoryKind.EdlUpdated);
    }
}
