using AudioMam.Application.Catalog.Search;
using FluentAssertions;
using Xunit;

namespace AudioMam.Tests.Application.Catalog;

/// <summary>
/// Sprint 14 T011 (feature 022) — the structured filters value type: blank-to-null folding, the
/// date-field/bound coupling, open-ended bounds, and the inverted-range "matches nothing" rule
/// (FR-005–FR-008). Infrastructure-free (Principle VIII).
/// </summary>
public class SearchFiltersTests
{
    [Fact]
    public void None_is_inactive_and_matches_everything()
    {
        SearchFilters.None.IsActive.Should().BeFalse();
        SearchFilters.None.MatchesNothing.Should().BeFalse();
    }

    [Fact]
    public void Blank_text_filters_fold_to_null()
    {
        var f = SearchFilters.Create("  ", "\t", null, null, null, null, null);

        f.NameContains.Should().BeNull();
        f.TitleContains.Should().BeNull();
        f.IsActive.Should().BeFalse();
    }

    [Fact]
    public void A_name_filter_is_active_and_trimmed()
    {
        var f = SearchFilters.Create("  thời sự ", null, null, null, null, null, null);

        f.NameContains.Should().Be("thời sự");
        f.IsActive.Should().BeTrue();
    }

    [Fact]
    public void A_date_bound_without_a_chosen_field_is_dropped()
    {
        var f = SearchFilters.Create(
            null, null, dateField: null,
            dateFrom: DateTimeOffset.UnixEpoch, dateTo: null, null, null);

        f.DateFrom.Should().BeNull();
        f.DateTo.Should().BeNull();
        f.DateField.Should().BeNull();
        f.IsActive.Should().BeFalse();
    }

    [Fact]
    public void A_chosen_date_field_with_no_bound_is_cleared()
    {
        var f = SearchFilters.Create(
            null, null, SearchDateField.Air, dateFrom: null, dateTo: null, null, null);

        f.DateField.Should().BeNull();
        f.IsActive.Should().BeFalse();
    }

    [Fact]
    public void An_open_ended_date_lower_bound_is_preserved()
    {
        var from = DateTimeOffset.Parse("2026-01-01T00:00:00Z");
        var f = SearchFilters.Create(
            null, null, SearchDateField.Import, dateFrom: from, dateTo: null, null, null);

        f.DateField.Should().Be(SearchDateField.Import);
        f.DateFrom.Should().Be(from);
        f.DateTo.Should().BeNull();
        f.IsActive.Should().BeTrue();
    }

    [Fact]
    public void A_duration_lower_bound_is_active()
    {
        var f = SearchFilters.Create(null, null, null, null, null, durationFromMs: 600_000, null);

        f.DurationFromMs.Should().Be(600_000);
        f.IsActive.Should().BeTrue();
        f.MatchesNothing.Should().BeFalse();
    }

    [Fact]
    public void An_inverted_date_range_matches_nothing()
    {
        var f = SearchFilters.Create(
            null, null, SearchDateField.Import,
            dateFrom: DateTimeOffset.Parse("2026-06-01T00:00:00Z"),
            dateTo: DateTimeOffset.Parse("2026-01-01T00:00:00Z"), null, null);

        f.MatchesNothing.Should().BeTrue();
    }

    [Fact]
    public void An_inverted_duration_range_matches_nothing()
    {
        var f = SearchFilters.Create(null, null, null, null, null,
            durationFromMs: 900_000, durationToMs: 600_000);

        f.MatchesNothing.Should().BeTrue();
    }
}
