using System.Text.Json;
using AudioMam.Domain;
using AudioMam.Domain.Editor;
using AudioMam.Domain.Editor.ValueObjects;
using AudioMam.Domain.Identity;
using FluentAssertions;
using Xunit;

namespace AudioMam.Tests.Domain.Editor;

/// <summary>
/// Feature 029 US2 (T016): the append-only edit-history entry. Immutable; the Exported factory
/// captures the base name, format, and destination in canonical camelCase JSON; the kind round-trips
/// through its stable wire form.
/// </summary>
public class EditHistoryEntryTests
{
    [Fact]
    public void Exported_captures_actor_time_and_detail()
    {
        var edit = EditId.New();
        var actor = new UserId(Guid.NewGuid());
        var at = DateTimeOffset.Parse("2026-07-11T10:00:00Z");

        var entry = EditHistoryEntry.Exported(edit, actor, at, "My Edit-20260711T100000000Z", "bwf");

        entry.EditId.Should().Be(edit);
        entry.ActorId.Should().Be(actor);
        entry.OccurredAt.Should().Be(at);
        entry.Kind.Should().Be(EditHistoryKind.Exported);

        using var detail = JsonDocument.Parse(entry.Detail);
        detail.RootElement.GetProperty("exportedAs").GetString().Should().Be("My Edit-20260711T100000000Z");
        detail.RootElement.GetProperty("format").GetString().Should().Be("bwf");
        detail.RootElement.GetProperty("destination").GetString().Should().Be("watch-folder");
    }

    [Fact]
    public void Kind_round_trips_through_its_wire_form()
    {
        EditHistoryEntry.ToWire(EditHistoryKind.Exported).Should().Be("exported");
        EditHistoryEntry.FromWire("exported").Should().Be(EditHistoryKind.Exported);
    }

    [Fact]
    public void FromWire_rejects_an_unknown_kind()
    {
        var act = () => EditHistoryEntry.FromWire("nope");
        act.Should().Throw<DomainException>();
    }
}
