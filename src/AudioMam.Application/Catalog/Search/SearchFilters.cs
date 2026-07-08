using System.Text;

namespace AudioMam.Application.Catalog.Search;

/// <summary>Which date the date-range filter targets (feature 022 FR-006, clarified): the file's
/// import date (<c>file_media.imported_at</c>, feature 015) or its air date (<c>files.air_at</c>,
/// feature 018). The user picks; a file lacking the chosen date is excluded from a bounded range.</summary>
public enum SearchDateField { Import, Air }

/// <summary>
/// The structured filters that narrow an advanced search by property rather than matched word
/// (feature 022 FR-005–FR-008): name/title substrings, a date range over a selectable date field,
/// and a duration range. Pure and infrastructure-free (unit-testable). Duration is carried in
/// <b>milliseconds</b> (the domain unit); the API converts whole seconds → ms at the boundary
/// (see contract). Normalization folds blank text to null and drops a date bound with no chosen
/// field; an inverted range (from &gt; to) is reported as matching nothing rather than erroring.
/// </summary>
public sealed record SearchFilters(
    string? NameContains,
    string? TitleContains,
    SearchDateField? DateField,
    DateTimeOffset? DateFrom,
    DateTimeOffset? DateTo,
    long? DurationFromMs,
    long? DurationToMs)
{
    /// <summary>No filters applied.</summary>
    public static readonly SearchFilters None =
        new(null, null, null, null, null, null, null);

    public static SearchFilters Create(
        string? nameContains,
        string? titleContains,
        SearchDateField? dateField,
        DateTimeOffset? dateFrom,
        DateTimeOffset? dateTo,
        long? durationFromMs,
        long? durationToMs)
    {
        // A date bound with no chosen field is meaningless — drop the bounds (repair, FR-006).
        if (dateField is null)
        {
            dateFrom = null;
            dateTo = null;
        }
        // A chosen field with no bound is inert — clear it so IsActive stays honest.
        else if (dateFrom is null && dateTo is null)
        {
            dateField = null;
        }

        return new SearchFilters(
            Blank(nameContains), Blank(titleContains),
            dateField, dateFrom, dateTo, durationFromMs, durationToMs);
    }

    /// <summary>True when at least one filter constrains the search.</summary>
    public bool IsActive =>
        NameContains is not null || TitleContains is not null || DateField is not null
        || DurationFromMs is not null || DurationToMs is not null;

    /// <summary>An inverted range (from &gt; to) matches nothing — reported as empty rather than
    /// erroring (FR-006/FR-007). The reader short-circuits to an empty result.</summary>
    public bool MatchesNothing =>
        (DateFrom is { } df && DateTo is { } dt && df > dt)
        || (DurationFromMs is { } qf && DurationToMs is { } qt && qf > qt);

    private static string? Blank(string? s) =>
        string.IsNullOrWhiteSpace(s) ? null : s.Trim().Normalize(NormalizationForm.FormC);
}
