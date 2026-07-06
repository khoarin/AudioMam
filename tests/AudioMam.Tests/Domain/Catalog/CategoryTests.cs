using AudioMam.Domain;
using AudioMam.Domain.Catalog;
using AudioMam.Domain.Catalog.ValueObjects;
using FluentAssertions;
using Xunit;

namespace AudioMam.Tests.Domain.Catalog;

/// <summary>Category aggregate — hierarchical taxonomy distinct from storage folders (FR-008):
/// depth ≤ 10, validated names with the case/NFC-insensitive sibling key, protected system node.</summary>
public class CategoryTests
{
    private static CategoryName Name(string value = "News") => CategoryName.Create(value);

    [Fact]
    public void CreateRoot_has_no_parent_and_depth_one()
    {
        var node = Category.CreateRoot(Name("Tin tức"));

        node.ParentId.Should().BeNull();
        node.Depth.Should().Be(1);
        node.IsSystem.Should().BeFalse();
    }

    [Fact]
    public void CreateChild_increments_depth()
    {
        var root = Category.CreateRoot(Name("Tin tức"));

        var child = Category.CreateChild(root, Name("Thời sự"));

        child.ParentId.Should().Be(root.Id);
        child.Depth.Should().Be(2);
    }

    [Fact]
    public void CreateChild_beyond_max_depth_is_rejected()
    {
        var current = Category.CreateRoot(Name("L1"));
        for (var depth = 2; depth <= Category.MaxDepth; depth++)
            current = Category.CreateChild(current, Name($"L{depth}"));

        FluentActions.Invoking(() => Category.CreateChild(current, Name("Too deep")))
            .Should().Throw<DomainException>();
    }

    [Fact]
    public void CategoryName_comparison_key_treats_case_and_diacritic_forms_as_equal()
    {
        var upper = CategoryName.Create("THỜI SỰ");
        var lowerDecomposed = CategoryName.Create(
            "thời sự".Normalize(System.Text.NormalizationForm.FormD));

        upper.ComparisonKey.Should().Be(lowerDecomposed.ComparisonKey);
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("  ")]
    public void CategoryName_rejects_empty_or_whitespace(string? raw)
        => FluentActions.Invoking(() => CategoryName.Create(raw)).Should().Throw<DomainException>();

    [Fact]
    public void Rename_changes_the_name()
    {
        var node = Category.CreateRoot(Name("Old"));

        node.Rename(Name("New"));

        node.Name.Value.Should().Be("New");
    }

    [Fact]
    public void Rename_of_a_system_node_is_rejected()
    {
        var system = Category.Reconstitute(CategoryId.New(), Name("Uncategorized"), null, 1, isSystem: true);

        FluentActions.Invoking(() => system.Rename(Name("Other")))
            .Should().Throw<DomainException>();
    }
}
