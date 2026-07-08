using System.Text.Json;
using AudioMam.Domain.Catalog;
using AudioMam.Domain.Catalog.ValueObjects;
using AudioMam.Domain.Identity;
using FluentAssertions;
using Xunit;

namespace AudioMam.Tests.Domain.Catalog;

/// <summary>
/// Sprint 12 T015 — the new <c>exported</c> history kind (feature 019 US2): wire round-trip and
/// the factory's detail shape. Written first (Principle VIII).
/// </summary>
public class FileHistoryExportedTests
{
    private static readonly DateTimeOffset Now = new(2026, 7, 8, 3, 15, 30, TimeSpan.Zero);

    [Fact]
    public void Exported_kind_round_trips_through_its_wire_value()
    {
        FileHistoryEntry.ToWire(FileHistoryKind.Exported).Should().Be("exported");
        FileHistoryEntry.FromWire("exported").Should().Be(FileHistoryKind.Exported);
    }

    [Fact]
    public void Exported_factory_records_the_base_name_and_format()
    {
        var entry = FileHistoryEntry.Exported(
            FileId.New(), UserId.New(), Now, "ban-tin-20260708T031530123Z", "bwf");

        entry.Kind.Should().Be(FileHistoryKind.Exported);
        entry.OccurredAt.Should().Be(Now);

        using var detail = JsonDocument.Parse(entry.Detail);
        detail.RootElement.GetProperty("exportedAs").GetString().Should().Be("ban-tin-20260708T031530123Z");
        detail.RootElement.GetProperty("format").GetString().Should().Be("bwf");
    }
}
