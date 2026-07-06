using AudioMam.Domain;
using AudioMam.Domain.Catalog;
using AudioMam.Domain.Catalog.ValueObjects;
using AudioMam.Domain.Identity;
using FluentAssertions;
using Xunit;

namespace AudioMam.Tests.Domain.Catalog;

public class FolderTests
{
    private static FolderName Name(string value = "Folder") => FolderName.Create(value);

    [Fact]
    public void CreateRoot_has_no_parent_and_depth_one()
    {
        var folder = Folder.CreateRoot(Name("Root"), UserId.New(), isPersonal: false);

        folder.ParentId.Should().BeNull();
        folder.Depth.Should().Be(1);
        folder.IsDeleted.Should().BeFalse();
    }

    [Fact]
    public void CreateChild_increments_depth_and_inherits_personal_flag()
    {
        var owner = UserId.New();
        var root = Folder.CreateRoot(Name("Root"), owner, isPersonal: true);

        var child = Folder.CreateChild(root, Name("Child"), owner);

        child.ParentId.Should().Be(root.Id);
        child.Depth.Should().Be(2);
        child.IsPersonal.Should().BeTrue();
    }

    [Fact]
    public void CreateChild_beyond_max_depth_is_rejected()
    {
        var owner = UserId.New();
        var current = Folder.CreateRoot(Name("L1"), owner, isPersonal: false); // depth 1
        for (var depth = 2; depth <= Folder.MaxDepth; depth++)
            current = Folder.CreateChild(current, Name($"L{depth}"), owner);    // up to MaxDepth (3, FR-017)

        FluentActions.Invoking(() => Folder.CreateChild(current, Name($"L{Folder.MaxDepth + 1}"), owner))
            .Should().Throw<DomainException>();
    }

    [Fact]
    public void MarkDeleted_sets_recoverable_soft_delete_state()
    {
        var folder = Folder.CreateRoot(Name(), UserId.New(), isPersonal: false);
        var now = DateTimeOffset.UtcNow;

        folder.MarkDeleted(now);

        folder.IsDeleted.Should().BeTrue();
        folder.DeletedAt.Should().Be(now);
    }
}
