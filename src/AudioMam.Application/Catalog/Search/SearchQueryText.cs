using System.Text;

namespace AudioMam.Application.Catalog.Search;

/// <summary>
/// The user's quick-search query, normalized and split into terms (feature 021, FR-003/FR-013).
/// Pure and infrastructure-free so it is unit-testable without a database: it trims, NFC-normalizes
/// (so Vietnamese diacritic sequences compare consistently, FR-008), enforces the 3-character
/// minimum (below which no search runs), and splits into whitespace-separated terms. Diacritic/case
/// FOLDING happens in the reader's SQL (via <c>catalog.f_unaccent</c>), so this type carries the raw
/// terms verbatim. A whitespace-only, too-short, or letters-free query yields no terms
/// (<see cref="HasQuery"/> is false), which the use case treats as an empty result.
/// </summary>
public sealed class SearchQueryText
{
    /// <summary>Minimum trimmed length before a search runs (FR-013). Aligns with trigram indexing.</summary>
    public const int MinimumLength = 3;

    private SearchQueryText(bool meetsMinimumLength, IReadOnlyList<string> terms)
    {
        MeetsMinimumLength = meetsMinimumLength;
        Terms = terms;
    }

    /// <summary>True when the trimmed query reaches the 3-character minimum. When false the endpoint
    /// rejects a direct caller (<c>search_query_too_short</c>); the as-you-type client gates first.</summary>
    public bool MeetsMinimumLength { get; }

    /// <summary>The distinct query terms; empty when the query is too short / blank / letters-free.</summary>
    public IReadOnlyList<string> Terms { get; }

    /// <summary>True when there is at least one term to search for.</summary>
    public bool HasQuery => Terms.Count > 0;

    public static SearchQueryText Parse(string? raw)
    {
        var normalized = (raw ?? string.Empty).Normalize(NormalizationForm.FormC).Trim();
        if (normalized.Length < MinimumLength)
            return new SearchQueryText(meetsMinimumLength: false, []);

        // Only terms carrying a letter or digit count — a punctuation-/diacritic-mark-only query
        // clears the length threshold but yields no terms (an empty result), per spec Edge Cases.
        var terms = normalized
            .Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
            .Where(term => term.Any(char.IsLetterOrDigit))
            .ToArray();

        return new SearchQueryText(meetsMinimumLength: true, terms);
    }
}
