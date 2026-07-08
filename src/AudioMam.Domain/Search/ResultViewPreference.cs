namespace AudioMam.Domain.Search;

/// <summary>
/// A user's standing result-view preference (Sprint 14, feature 022 FR-012): which result columns are
/// shown and how results are sorted. Persisted per user in the <c>search</c> context and applied across
/// sessions; a profile's layout is transient over this (FR-014) and never overwrites it. Held as
/// primitives (column keys + sort field/direction strings) so the Domain stays free of the Application
/// query types and the value serializes cleanly to jsonb. Values are validated in the Application layer.
/// </summary>
public sealed record ResultViewPreference(
    IReadOnlyList<string> Columns,
    string SortField,
    string SortDirection)
{
    /// <summary>The Sprint 13 fixed default view — name, title and containing folder, in relevance order —
    /// returned to a user who has never customised anything (FR-012).</summary>
    public static ResultViewPreference Default { get; } =
        new(["name", "title", "folder"], "relevance", "asc");
}
