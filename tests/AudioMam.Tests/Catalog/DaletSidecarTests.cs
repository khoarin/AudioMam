using System.Xml.Linq;
using AudioMam.Application.Catalog.Mapping;
using AudioMam.Domain.Catalog;
using AudioMam.Domain.Catalog.ValueObjects;
using AudioMam.Domain.Identity;
using FluentAssertions;
using Xunit;

namespace AudioMam.Tests.Catalog;

/// <summary>
/// Sprint 12 T017 — the Dalet XML sidecar mapping (feature 019 US2, FR-004): resolved display
/// values, Vietnamese preservation, ISO-8601 UTC air date, optional fields, and the technical
/// block. Written first (Principle VIII). Pure — no I/O.
/// </summary>
public class DaletSidecarTests
{
    private static FileEntry ExportableFile()
    {
        var media = MediaInfo.Create(MediaFormat.Bwf, 65000, 48000, 2, 16, null, 6_240_000, "goc.wav");
        var file = FileEntry.CreateImported(
            FolderId.New(), FileName.Create("ban-tin.wav"), UserId.New(), FileTitle.Create("Bản tin buổi sáng"),
            new GroupId(Guid.NewGuid()), new CategoryId(Guid.NewGuid()), new StatusId(Guid.NewGuid()), media);
        file.UpdateMetadata(
            FileTitle.Create("Bản tin buổi sáng"), file.GroupId, file.CategoryId,
            MetadataText.Create("Mô tả tiếng Việt", "Description", 4000),
            MetadataText.Create("Phóng viên A", "Author", 4000),
            editor: null,
            source: MetadataText.Create("TTXVN", "Source", 4000),
            language: new LanguageId(Guid.NewGuid()),
            airAt: AirTime.Create(new DateTimeOffset(2026, 7, 9, 6, 0, 0, TimeSpan.FromHours(7))),
            keywords: [Keyword.Create("thời sự"), Keyword.Create("sáng")]);
        return file;
    }

    [Fact]
    public void Writes_well_formed_xml_with_resolved_display_values_and_vietnamese()
    {
        var xml = DaletSidecarWriter.Write(
            ExportableFile(), groupName: "Phòng Thời sự", categoryName: "Tin tức",
            statusCode: "OnAir", languageName: "Tiếng Việt");

        var doc = XDocument.Parse(xml); // throws if not well-formed
        var root = doc.Root!;
        root.Name.LocalName.Should().Be("DaletFile");
        root.Element("Title")!.Value.Should().Be("Bản tin buổi sáng");
        root.Element("Description")!.Value.Should().Be("Mô tả tiếng Việt");
        root.Element("Group")!.Value.Should().Be("Phòng Thời sự");
        root.Element("Category")!.Value.Should().Be("Tin tức");
        root.Element("Status")!.Value.Should().Be("OnAir");
        root.Element("Language")!.Value.Should().Be("Tiếng Việt");
        root.Element("Keywords")!.Elements("Keyword").Select(k => k.Value)
            .Should().Contain(new[] { "thời sự", "sáng" });
    }

    [Fact]
    public void Air_date_is_iso8601_utc()
    {
        var xml = DaletSidecarWriter.Write(ExportableFile(), "g", "c", "OnAir", "Tiếng Việt");
        // 2026-07-09 06:00 +07:00 == 2026-07-08 23:00 UTC.
        XDocument.Parse(xml).Root!.Element("AirDate")!.Value.Should().Be("2026-07-08T23:00:00Z");
    }

    [Fact]
    public void Technical_block_matches_the_media_info()
    {
        var xml = DaletSidecarWriter.Write(ExportableFile(), "g", "c", "OnAir", null);
        var tech = XDocument.Parse(xml).Root!.Element("Technical")!;
        tech.Element("Format")!.Value.Should().Be("bwf");
        tech.Element("DurationMs")!.Value.Should().Be("65000");
        tech.Element("SampleRateHz")!.Value.Should().Be("48000");
        tech.Element("Channels")!.Value.Should().Be("2");
        tech.Element("BitDepth")!.Value.Should().Be("16");
    }

    [Fact]
    public void Optional_empty_fields_are_omitted()
    {
        var media = MediaInfo.Create(MediaFormat.PcmWav, 1000, 44100, 1, 16, null, 100, "x.wav");
        var bare = FileEntry.CreateImported(
            FolderId.New(), FileName.Create("bare.wav"), UserId.New(), title: null,
            new GroupId(Guid.NewGuid()), new CategoryId(Guid.NewGuid()), new StatusId(Guid.NewGuid()), media);

        var xml = DaletSidecarWriter.Write(bare, "g", "c", "New", languageName: null);
        var root = XDocument.Parse(xml).Root!;
        root.Element("Title").Should().BeNull();
        root.Element("Language").Should().BeNull();
        root.Element("AirDate").Should().BeNull();
        root.Element("Keywords")!.Elements("Keyword").Should().BeEmpty();
    }
}
