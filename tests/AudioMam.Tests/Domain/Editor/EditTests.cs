using AudioMam.Domain.Editor;
using AudioMam.Domain.Editor.ValueObjects;
using AudioMam.Domain.Identity;
using FluentAssertions;
using Xunit;

namespace AudioMam.Tests.Domain.Editor;

/// <summary>Sprint 15 T030 (feature 023) — the Edit aggregate: create, rename, replace-document upsert,
/// per-user cap constant.</summary>
public class EditTests
{
    private static readonly UserId Owner = new(Guid.NewGuid());
    private static EditDocument Doc(string json = "{\"version\":1,\"timeline\":{\"sampleRate\":48000},\"tracks\":[]}")
        => EditDocument.Create(json);

    [Fact]
    public void Create_sets_owner_name_document_and_timestamps()
    {
        var now = DateTimeOffset.UnixEpoch;
        var edit = Edit.Create(EditName.Create("My edit"), Owner, Doc(), now);

        edit.OwnerId.Should().Be(Owner);
        edit.Name.Value.Should().Be("My edit");
        edit.CreatedAt.Should().Be(now);
        edit.UpdatedAt.Should().Be(now);
        edit.Id.Value.Should().NotBe(Guid.Empty);
    }

    [Fact]
    public void Rename_changes_name_and_bumps_updated_at()
    {
        var edit = Edit.Create(EditName.Create("Old"), Owner, Doc(), DateTimeOffset.UnixEpoch);
        var later = DateTimeOffset.UnixEpoch.AddMinutes(5);

        edit.Rename(EditName.Create("New"), later);

        edit.Name.Value.Should().Be("New");
        edit.UpdatedAt.Should().Be(later);
    }

    [Fact]
    public void ReplaceDocument_replaces_in_place_and_bumps_updated_at()
    {
        var edit = Edit.Create(EditName.Create("Edit"), Owner, Doc(), DateTimeOffset.UnixEpoch);
        var later = DateTimeOffset.UnixEpoch.AddMinutes(10);
        var next = Doc("{\"version\":1,\"timeline\":{\"sampleRate\":44100},\"tracks\":[]}");

        edit.ReplaceDocument(next, later);

        edit.Document.Json.Should().Contain("44100");
        edit.UpdatedAt.Should().Be(later);
        edit.CreatedAt.Should().Be(DateTimeOffset.UnixEpoch); // unchanged
    }

    [Fact]
    public void Has_a_per_user_cap()
        => Edit.MaxPerUser.Should().BeGreaterThan(0);
}
