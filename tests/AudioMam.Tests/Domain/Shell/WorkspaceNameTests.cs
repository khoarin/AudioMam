using System.Text;
using AudioMam.Domain;
using AudioMam.Domain.Shell.ValueObjects;
using FluentAssertions;
using Xunit;

namespace AudioMam.Tests.Domain.Shell;

public class WorkspaceNameTests
{
    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("   ")]
    public void Rejects_empty_or_whitespace(string? raw)
        => FluentActions.Invoking(() => WorkspaceName.Create(raw)).Should().Throw<DomainException>();

    [Fact]
    public void Rejects_over_length()
        => FluentActions.Invoking(() => WorkspaceName.Create(new string('a', WorkspaceName.MaxLength + 1)))
            .Should().Throw<DomainException>();

    [Fact]
    public void Accepts_max_length()
        => WorkspaceName.Create(new string('a', WorkspaceName.MaxLength)).Value
            .Should().HaveLength(WorkspaceName.MaxLength);

    [Fact]
    public void Trims_surrounding_whitespace()
        => WorkspaceName.Create("  Mix  ").Value.Should().Be("Mix");

    [Fact]
    public void Accepts_vietnamese_names()
        => WorkspaceName.Create("Phát sóng").Value.Should().Be("Phát sóng");

    [Fact]
    public void Comparison_key_is_case_insensitive()
        => WorkspaceName.Create("Mix").ComparisonKey
            .Should().Be(WorkspaceName.Create("MIX").ComparisonKey);

    [Fact]
    public void Comparison_key_is_unicode_normalized_for_vietnamese()
    {
        const string composed = "Phát sóng";
        var decomposed = composed.Normalize(NormalizationForm.FormD); // different code points, same text

        decomposed.Should().NotBe(composed); // sanity: the raw strings differ
        WorkspaceName.Create(composed).ComparisonKey
            .Should().Be(WorkspaceName.Create(decomposed).ComparisonKey);
    }
}
