namespace AudioMam.Application.Catalog.Search;

/// <summary>A sortable result column (feature 022 FR-011). <see cref="Relevance"/> is the Sprint 13
/// default ordering (name/title weighted); the rest are explicit user sorts over result columns.</summary>
public enum SearchSortField { Relevance, Name, Title, ImportDate, AirDate, Duration, Format, Status }

public enum SearchSortDirection { Asc, Desc }

/// <summary>
/// The result sort (feature 022 FR-011). An explicit field overrides the Sprint 13 relevance order
/// while active; missing values sort last (NULLS LAST) in the reader. Neutral — a future Elasticsearch
/// adapter maps the same field/direction to its own sort clause (research §7).
/// </summary>
public sealed record SearchSort(SearchSortField Field, SearchSortDirection Direction)
{
    /// <summary>The default: Sprint 13 relevance ordering (name/title weighted, then Vietnamese collation).</summary>
    public static readonly SearchSort Relevance = new(SearchSortField.Relevance, SearchSortDirection.Asc);

    public bool IsRelevance => Field == SearchSortField.Relevance;
}
