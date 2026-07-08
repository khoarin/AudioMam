using AudioMam.Domain;

namespace AudioMam.Application.Search;

/// <summary>
/// Validates a result-view configuration (Sprint 14, feature 022 FR-010–FR-012): the visible column
/// keys and the sort field/direction must be from the known sets. Shared by the preference use case
/// and (later) profile definitions so an invalid view is rejected consistently.
/// </summary>
public static class SearchViewValidation
{
    public static readonly IReadOnlySet<string> AllowedColumns = new HashSet<string>
    {
        "name", "title", "folder", "status", "importDate", "airDate",
        "duration", "format", "author", "editor", "source", "keywords",
    };

    public static readonly IReadOnlySet<string> AllowedSortFields = new HashSet<string>
    {
        "relevance", "name", "title", "importDate", "airDate", "duration", "format", "status",
    };

    public static readonly IReadOnlySet<string> AllowedSortDirections = new HashSet<string> { "asc", "desc" };

    public static void Validate(IReadOnlyList<string> columns, string sortField, string sortDirection)
    {
        if (columns is null || columns.Count == 0)
            throw new DomainException("At least one result column must be selected.");
        foreach (var column in columns)
            if (!AllowedColumns.Contains(column))
                throw new DomainException($"Unknown result column '{column}'.");
        if (!AllowedSortFields.Contains(sortField))
            throw new DomainException($"Unknown sort field '{sortField}'.");
        if (!AllowedSortDirections.Contains(sortDirection))
            throw new DomainException($"Unknown sort direction '{sortDirection}'.");
    }
}
