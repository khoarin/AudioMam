using AudioMam.Application.Catalog.Search;
using FluentAssertions;
using Xunit;

namespace AudioMam.Tests.Application.Catalog;

/// <summary>
/// Sprint 14 T010 (feature 022) — the pure boolean query parser: implicit/explicit AND, OR grouping,
/// NOT exclusion, quoted phrases, fixed precedence NOT &gt; AND &gt; OR (no parentheses), the
/// 3-character minimum on the longest required literal, and non-fatal repair of malformed operators
/// (FR-001–FR-004). Infrastructure-free (Principle VIII).
/// </summary>
public class SearchQueryTests
{
    [Fact]
    public void Bare_adjacent_terms_bind_with_implicit_and()
    {
        var q = SearchQuery.Parse("bão lũ");

        q.Groups.Should().ContainSingle();
        q.Groups[0].Required.Select(l => l.Text).Should().Equal("bão", "lũ");
        q.Groups[0].Excluded.Should().BeEmpty();
        q.HasQuery.Should().BeTrue();
    }

    [Fact]
    public void Explicit_and_puts_both_operands_in_one_group()
    {
        var q = SearchQuery.Parse("bão AND lũ");

        q.Groups.Should().ContainSingle();
        q.Groups[0].Required.Select(l => l.Text).Should().Equal("bão", "lũ");
    }

    [Fact]
    public void Or_splits_into_separate_groups()
    {
        var q = SearchQuery.Parse("bão OR lũ");

        q.Groups.Should().HaveCount(2);
        q.Groups[0].Required.Select(l => l.Text).Should().Equal("bão");
        q.Groups[1].Required.Select(l => l.Text).Should().Equal("lũ");
    }

    [Fact]
    public void Not_excludes_its_operand_within_the_group()
    {
        var q = SearchQuery.Parse("bão NOT 2020");

        q.Groups.Should().ContainSingle();
        q.Groups[0].Required.Select(l => l.Text).Should().Equal("bão");
        q.Groups[0].Excluded.Select(l => l.Text).Should().Equal("2020");
    }

    [Fact]
    public void A_quoted_span_is_one_phrase_literal()
    {
        var q = SearchQuery.Parse("\"thu âm buổi sáng\"");

        q.Groups.Should().ContainSingle();
        var literal = q.Groups[0].Required.Should().ContainSingle().Subject;
        literal.IsPhrase.Should().BeTrue();
        literal.Text.Should().Be("thu âm buổi sáng");
    }

    [Fact]
    public void And_binds_tighter_than_or()
    {
        // a OR b AND c  ==  (a) OR (b AND c)
        var q = SearchQuery.Parse("a1a OR b2b AND c3c");

        q.Groups.Should().HaveCount(2);
        q.Groups[0].Required.Select(l => l.Text).Should().Equal("a1a");
        q.Groups[1].Required.Select(l => l.Text).Should().Equal("b2b", "c3c");
    }

    [Fact]
    public void A_not_only_query_yields_no_group_and_no_query()
    {
        var q = SearchQuery.Parse("NOT 2020");

        q.Groups.Should().BeEmpty();
        q.HasQuery.Should().BeFalse();
    }

    [Theory]
    [InlineData("bão AND")]     // dangling trailing operator
    [InlineData("AND bão")]     // leading operator
    [InlineData("bão OR OR lũ")] // doubled operator
    [InlineData("bão NOT AND lũ")] // NOT with no operand before AND
    public void Malformed_operators_are_repaired_and_never_throw(string raw)
    {
        var act = () => SearchQuery.Parse(raw);

        act.Should().NotThrow();
        SearchQuery.Parse(raw).HasQuery.Should().BeTrue("a repaired query still finds its real terms");
    }

    [Fact]
    public void Doubled_operators_do_not_produce_empty_groups()
    {
        var q = SearchQuery.Parse("bão OR OR lũ");

        q.Groups.Should().HaveCount(2);
        q.Groups.Should().OnlyContain(g => g.Required.Count > 0);
    }

    [Fact]
    public void The_minimum_length_gate_measures_the_longest_required_literal()
    {
        SearchQuery.Parse("ab").MeetsMinimumLength.Should().BeFalse();
        SearchQuery.Parse("abc").MeetsMinimumLength.Should().BeTrue();
        // a short excluded term must not defeat the gate when a long required term is present
        SearchQuery.Parse("programme NOT ab").MeetsMinimumLength.Should().BeTrue();
    }
}
