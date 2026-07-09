using System.Text;
using AudioMam.Domain;
using AudioMam.Domain.Editor.ValueObjects;
using FluentAssertions;
using Xunit;

namespace AudioMam.Tests.Domain.Editor;

/// <summary>Sprint 15 T028 (feature 023) — the edit name value object: required, length-capped, trimmed,
/// NFC-normalized, case/diacritic-insensitive comparison key (FR-012). Mirrors WorkspaceName.</summary>
public class EditNameTests
{
    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("   ")]
    public void Rejects_empty_or_whitespace(string? raw)
        => FluentActions.Invoking(() => EditName.Create(raw)).Should().Throw<DomainException>();

    [Fact]
    public void Rejects_over_length()
        => FluentActions.Invoking(() => EditName.Create(new string('a', EditName.MaxLength + 1)))
            .Should().Throw<DomainException>();

    [Fact]
    public void Accepts_max_length()
        => EditName.Create(new string('a', EditName.MaxLength)).Value
            .Should().HaveLength(EditName.MaxLength);

    [Fact]
    public void Trims_surrounding_whitespace()
        => EditName.Create("  Evening bulletin  ").Value.Should().Be("Evening bulletin");

    [Fact]
    public void Accepts_vietnamese_names()
        => EditName.Create("Bản tin tối").Value.Should().Be("Bản tin tối");

    [Fact]
    public void Comparison_key_is_case_insensitive()
        => EditName.Create("Mix").ComparisonKey.Should().Be(EditName.Create("MIX").ComparisonKey);

    [Fact]
    public void Comparison_key_is_unicode_normalized_for_vietnamese()
    {
        const string composed = "Bản tin";
        var decomposed = composed.Normalize(NormalizationForm.FormD);

        decomposed.Should().NotBe(composed);
        EditName.Create(composed).ComparisonKey.Should().Be(EditName.Create(decomposed).ComparisonKey);
    }
}
