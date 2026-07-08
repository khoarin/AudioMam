using AudioMam.Application.Catalog.Search;
using FluentAssertions;
using Xunit;

namespace AudioMam.Tests.Application.Catalog;

/// <summary>Unit tests for the query-text value (feature 021, FR-003/FR-013). Infrastructure-free.</summary>
public class SearchQueryTextTests
{
    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("   ")]
    [InlineData("a")]
    [InlineData("ab")]
    [InlineData("  ab ")]
    public void Too_short_or_blank_queries_have_no_terms(string? raw)
    {
        var query = SearchQueryText.Parse(raw);

        query.HasQuery.Should().BeFalse();
        query.Terms.Should().BeEmpty();
    }

    [Fact]
    public void Punctuation_only_query_has_no_terms()
    {
        SearchQueryText.Parse("...").HasQuery.Should().BeFalse();
        SearchQueryText.Parse("-- —").HasQuery.Should().BeFalse();
    }

    [Fact]
    public void A_three_character_query_is_the_minimum_that_searches()
    {
        var query = SearchQueryText.Parse("thu");

        query.HasQuery.Should().BeTrue();
        query.Terms.Should().ContainSingle().Which.Should().Be("thu");
    }

    [Fact]
    public void Splits_whitespace_separated_terms_and_trims()
    {
        var query = SearchQueryText.Parse("  thu   am  ");

        query.Terms.Should().Equal("thu", "am");
    }

    [Fact]
    public void Preserves_vietnamese_characters_for_the_reader_to_fold()
    {
        // Folding is the reader's job (SQL f_unaccent); the value keeps the raw term verbatim.
        var query = SearchQueryText.Parse("Thu Âm");

        query.Terms.Should().Equal("Thu", "Âm");
    }
}
