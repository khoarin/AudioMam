using System.Text;
using AudioMam.Domain;
using AudioMam.Domain.Catalog.ValueObjects;
using FluentAssertions;
using Xunit;

namespace AudioMam.Tests.Domain.Catalog;

public class FolderNameTests
{
    [Theory]
    [InlineData("")]
    [InlineData("   ")]
    public void Rejects_empty_or_whitespace(string raw)
        => FluentActions.Invoking(() => FolderName.Create(raw)).Should().Throw<DomainException>();

    [Fact]
    public void Rejects_over_length()
        => FluentActions.Invoking(() => FolderName.Create(new string('a', FolderName.MaxLength + 1)))
            .Should().Throw<DomainException>();

    [Fact]
    public void Trims_surrounding_whitespace()
        => FolderName.Create("  Newsroom  ").Value.Should().Be("Newsroom");

    [Fact]
    public void Comparison_key_is_case_insensitive()
        => FolderName.Create("Newsroom").ComparisonKey
            .Should().Be(FolderName.Create("NEWSROOM").ComparisonKey);

    [Fact]
    public void Comparison_key_is_unicode_normalized_for_vietnamese()
    {
        const string composed = "Thời sự";
        var decomposed = composed.Normalize(NormalizationForm.FormD); // different code points, same text

        decomposed.Should().NotBe(composed); // sanity: the raw strings differ
        FolderName.Create(composed).ComparisonKey
            .Should().Be(FolderName.Create(decomposed).ComparisonKey);
    }
}
