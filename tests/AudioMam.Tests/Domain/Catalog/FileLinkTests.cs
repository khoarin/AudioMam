using AudioMam.Domain.Catalog;
using AudioMam.Domain.Catalog.ValueObjects;
using AudioMam.Domain.Identity;
using FluentAssertions;
using Xunit;

namespace AudioMam.Tests.Domain.Catalog;

/// <summary>
/// Sprint 10 T005 — FileLink entity (feature 017, research D1). A link is an appearance of a root
/// file in an additional folder and carries nothing of its own; cross-aggregate rules (same-folder
/// refusal, name reservation) are Application concerns. Written first (Principle VIII).
/// </summary>
public sealed class FileLinkTests
{
    private static readonly UserId Actor = new(Guid.NewGuid());
    private static readonly DateTimeOffset Now = new(2026, 7, 7, 8, 0, 0, TimeSpan.Zero);

    [Fact]
    public void Create_assigns_identity_and_carries_every_field()
    {
        var file = FileId.New();
        var folder = FolderId.New();

        var link = FileLink.Create(file, folder, Actor, Now);

        link.Id.Value.Should().NotBeEmpty();
        link.FileId.Should().Be(file);
        link.FolderId.Should().Be(folder);
        link.CreatedBy.Should().Be(Actor);
        link.CreatedAt.Should().Be(Now);
    }

    [Fact]
    public void Create_assigns_distinct_identities()
    {
        var file = FileId.New();
        var folder = FolderId.New();

        var first = FileLink.Create(file, folder, Actor, Now);
        var second = FileLink.Create(file, folder, Actor, Now);

        first.Id.Should().NotBe(second.Id, "each appearance has its own identity");
    }

    [Fact]
    public void Reconstitute_round_trips_persisted_state()
    {
        var id = LinkId.New();
        var file = FileId.New();
        var folder = FolderId.New();

        var link = FileLink.Reconstitute(id, file, folder, Now, Actor);

        link.Id.Should().Be(id);
        link.FileId.Should().Be(file);
        link.FolderId.Should().Be(folder);
        link.CreatedAt.Should().Be(Now);
        link.CreatedBy.Should().Be(Actor);
    }
}
