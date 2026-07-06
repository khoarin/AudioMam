using System.Text;
using AudioMam.Domain;
using AudioMam.Domain.Catalog;
using AudioMam.Domain.Catalog.ValueObjects;
using AudioMam.Domain.Identity;
using FluentAssertions;
using Xunit;

namespace AudioMam.Tests.Domain.Catalog;

/// <summary>FileEntry aggregate + FileName/FileTitle value objects (FR-001..FR-003). Uniqueness
/// within a folder is re-checked at the repository/DB boundary; the domain contributes the
/// case-insensitive, NFC comparison key.</summary>
public class FileEntryTests
{
    private static FileEntry Create(string name = "Take 1") => FileEntry.Create(
        FolderId.New(), FileName.Create(name), UserId.New(),
        title: null, new GroupId(Guid.NewGuid()), CategoryId.New(), StatusId.New());

    [Fact]
    public void Create_carries_all_metadata_and_is_live()
    {
        var folder = FolderId.New();
        var owner = UserId.New();
        var group = new GroupId(Guid.NewGuid());
        var category = CategoryId.New();
        var status = StatusId.New();

        var file = FileEntry.Create(folder, FileName.Create("Bản tin sáng"),
            owner, FileTitle.Create("Morning news"), group, category, status);

        file.FolderId.Should().Be(folder);
        file.Name.Value.Should().Be("Bản tin sáng");
        file.Title!.Value.Should().Be("Morning news");
        file.OwnerId.Should().Be(owner);
        file.GroupId.Should().Be(group);
        file.CategoryId.Should().Be(category);
        file.StatusId.Should().Be(status);
        file.IsDeleted.Should().BeFalse();
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("   ")]
    public void FileName_rejects_empty_or_whitespace(string? raw)
        => FluentActions.Invoking(() => FileName.Create(raw)).Should().Throw<DomainException>();

    [Fact]
    public void FileName_rejects_over_length()
        => FluentActions.Invoking(() => FileName.Create(new string('a', FileName.MaxLength + 1)))
            .Should().Throw<DomainException>();

    [Fact]
    public void FileName_normalizes_to_NFC_and_trims()
    {
        var composed = "Bản tin".Normalize(NormalizationForm.FormC);
        var decomposed = composed.Normalize(NormalizationForm.FormD);

        var name = FileName.Create($"  {decomposed}  ");

        name.Value.Should().Be(composed);
    }

    [Fact]
    public void FileName_comparison_key_treats_case_and_diacritic_forms_as_equal()
    {
        var upperComposed = FileName.Create("BẢN TIN SÁNG".Normalize(NormalizationForm.FormC));
        var lowerDecomposed = FileName.Create("bản tin sáng".Normalize(NormalizationForm.FormD));

        upperComposed.ComparisonKey.Should().Be(lowerDecomposed.ComparisonKey);
    }

    [Fact]
    public void FileTitle_is_optional_and_null_stays_null()
        => FileTitle.Create(null).Should().BeNull();

    [Fact]
    public void MarkDeleted_sets_recoverable_soft_delete_state()
    {
        var file = Create();
        var now = DateTimeOffset.UtcNow;

        file.MarkDeleted(now);

        file.IsDeleted.Should().BeTrue();
        file.DeletedAt.Should().Be(now);
    }
}
