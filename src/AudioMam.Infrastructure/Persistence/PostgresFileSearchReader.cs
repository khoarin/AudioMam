using AudioMam.Application.Abstractions;
using AudioMam.Application.Catalog.Search;
using Dapper;

namespace AudioMam.Infrastructure.Persistence;

/// <summary>
/// PostgreSQL adapter for advanced search (feature 021, widened for 022, research §1/§5/§7). Each
/// literal is matched as a diacritic-folded SUBSTRING (<c>catalog.f_unaccent</c>) against the V8
/// normalized columns — trigram-GIN accelerated. The boolean query arrives as disjunctive normal form
/// and translates to <c>(group) OR (group)</c>, each group an AND of required <c>LIKE</c>s and
/// excluded <c>NOT LIKE</c>s. Structured filters intersect; name is browse-level, while title/date/
/// duration filters are read-gated so a hidden attribute can never narrow — and thereby reveal — a
/// browse-only file (FR-009 / SC-007). Visibility comes from the folder-id sets the use case computed:
/// a file appears only in a browsable folder; read-level detail (title + Sprint 14 columns) is
/// returned only in a readable one. Results order by the requested sort (NULLS LAST) or the Sprint 13
/// relevance bucket (name/title weighted). Fetches <c>limit + 1</c> for the "more" probe (FR-012).
/// This is the swap seam: an Elasticsearch adapter implements the same <see cref="IFileSearchReader"/>.
/// </summary>
public sealed class PostgresFileSearchReader(CatalogSession session) : IFileSearchReader
{
    private sealed class Row
    {
        public Guid Id { get; set; }
        public Guid FolderId { get; set; }
        public string FolderPath { get; set; } = string.Empty;
        public string Name { get; set; } = string.Empty;
        public string? Title { get; set; }
        public bool DetailPermitted { get; set; }
        public string? StatusCode { get; set; }
        public string Kind { get; set; } = "audio";
        public DateTime? ImportedAt { get; set; }
        public DateTime? AirAt { get; set; }
        public long? DurationMs { get; set; }
        public string? Format { get; set; }
        public string? Author { get; set; }
        public string? Editor { get; set; }
        public string? Source { get; set; }
        public string[]? Keywords { get; set; }
    }

    public async Task<IReadOnlyList<SearchHit>> SearchAsync(
        SearchQuery query,
        SearchFilters filters,
        SearchSort sort,
        IReadOnlySet<Guid> browsableFolderIds,
        IReadOnlySet<Guid> readableFolderIds,
        int limit,
        CancellationToken ct)
    {
        if (browsableFolderIds.Count == 0 || filters.MatchesNothing)
            return [];
        if (!query.HasQuery && !filters.IsActive)
            return [];

        var p = new DynamicParameters();
        p.Add("browsable", browsableFolderIds.ToArray());
        p.Add("readable", readableFolderIds.ToArray());
        p.Add("lim", limit + 1);

        var where = new List<string> { "f.is_deleted = false", "f.folder_id = ANY(@browsable)" };
        var primary = new List<string>();   // name/title-match clauses for the relevance bucket (FR-004)
        var index = 0;

        static string Pattern(string param) => $"('%' || catalog.f_unaccent(@{param}) || '%')";

        // A literal matched anywhere the actor may see it: name (browse-level) or, only where readable,
        // any detail field / keyword (FR-009 — the read gate prevents leaking hidden detail).
        static string AnyFieldMatch(string param)
        {
            var pat = Pattern(param);
            return $"(f.search_name LIKE {pat} OR (f.folder_id = ANY(@readable) AND ("
                 + $"f.search_title LIKE {pat} OR f.search_description LIKE {pat} "
                 + $"OR f.search_author LIKE {pat} OR f.search_editor LIKE {pat} "
                 + $"OR f.search_source LIKE {pat} "
                 + $"OR EXISTS (SELECT 1 FROM catalog.file_keywords k "
                 + $"WHERE k.file_id = f.id AND k.search_keyword LIKE {pat}))))";
        }

        if (query.HasQuery)
        {
            var groups = new List<string>();
            foreach (var group in query.Groups)
            {
                var conjuncts = new List<string>();
                foreach (var lit in group.Required)
                {
                    var param = $"t{index++}";
                    p.Add(param, lit.Text);
                    conjuncts.Add(AnyFieldMatch(param));
                    primary.Add($"f.search_name LIKE {Pattern(param)} "
                              + $"OR (f.folder_id = ANY(@readable) AND f.search_title LIKE {Pattern(param)})");
                }
                foreach (var lit in group.Excluded)
                {
                    var param = $"t{index++}";
                    p.Add(param, lit.Text);
                    conjuncts.Add($"NOT {AnyFieldMatch(param)}");
                }
                if (conjuncts.Count > 0)
                    groups.Add("(" + string.Join(" AND ", conjuncts) + ")");
            }
            if (groups.Count > 0)
                where.Add("(" + string.Join(" OR ", groups) + ")");
        }

        // Structured filters. Name is browse-level; the rest are read-gated (see class remarks).
        if (filters.NameContains is { } name)
        {
            p.Add("f_name", name);
            where.Add($"f.search_name LIKE {Pattern("f_name")}");
        }
        if (filters.TitleContains is { } title)
        {
            p.Add("f_title", title);
            where.Add($"(f.folder_id = ANY(@readable) AND f.search_title LIKE {Pattern("f_title")})");
        }
        if (filters.DurationFromMs is { } durFrom)
        {
            p.Add("dur_from", durFrom);
            where.Add("(f.folder_id = ANY(@readable) AND fm.duration_ms >= @dur_from)");
        }
        if (filters.DurationToMs is { } durTo)
        {
            p.Add("dur_to", durTo);
            where.Add("(f.folder_id = ANY(@readable) AND fm.duration_ms <= @dur_to)");
        }
        if (filters.DateField is { } field && (filters.DateFrom is not null || filters.DateTo is not null))
        {
            var col = field == SearchDateField.Import ? "fm.imported_at" : "f.air_at";
            if (filters.DateFrom is { } from)
            {
                p.Add("date_from", from);
                where.Add($"(f.folder_id = ANY(@readable) AND {col} >= @date_from)");
            }
            if (filters.DateTo is { } to)
            {
                p.Add("date_to", to);
                where.Add($"(f.folder_id = ANY(@readable) AND {col} <= @date_to)");
            }
        }

        const string detail = "f.folder_id = ANY(@readable)";
        var sql = $"""
            SELECT f.id AS Id, f.folder_id AS FolderId, fo.name AS FolderPath, f.name AS Name,
                   CASE WHEN {detail} THEN f.title END AS Title,
                   ({detail}) AS DetailPermitted,
                   st.code AS StatusCode, f.kind AS Kind,
                   CASE WHEN {detail} THEN fm.imported_at END AS ImportedAt,
                   CASE WHEN {detail} THEN f.air_at END AS AirAt,
                   CASE WHEN {detail} THEN fm.duration_ms END AS DurationMs,
                   CASE WHEN {detail} THEN fm.format END AS Format,
                   CASE WHEN {detail} THEN f.author END AS Author,
                   CASE WHEN {detail} THEN f.editor END AS Editor,
                   CASE WHEN {detail} THEN f.source END AS Source,
                   CASE WHEN {detail} THEN (SELECT array_agg(k.keyword ORDER BY k.keyword)
                        FROM catalog.file_keywords k WHERE k.file_id = f.id) END AS Keywords
            FROM catalog.files f
            JOIN catalog.folders fo ON fo.id = f.folder_id
            JOIN catalog.statuses st ON st.id = f.status_id
            LEFT JOIN catalog.file_media fm ON fm.file_id = f.id
            WHERE {string.Join(" AND ", where)}
            ORDER BY {BuildOrderBy(sort, primary)}
            LIMIT @lim
            """;

        var conn = await session.GetConnectionAsync(ct);
        var rows = await conn.QueryAsync<Row>(new CommandDefinition(
            sql, p, session.Transaction, cancellationToken: ct));

        return rows.Select(r => new SearchHit(
            r.Id, r.FolderId, r.FolderPath, r.Name, r.Title, r.DetailPermitted,
            r.StatusCode, AsUtc(r.ImportedAt), AsUtc(r.AirAt), r.DurationMs, r.Format,
            r.Author, r.Editor, r.Source, r.Keywords, r.Kind)).ToList();
    }

    /// <summary>Relevance keeps the Sprint 13 bucket (name/title match ranks above body-only) then the
    /// Vietnamese collation; an explicit sort orders by the chosen column with missing values last.</summary>
    private static string BuildOrderBy(SearchSort sort, IReadOnlyList<string> primary)
    {
        const string tiebreak = "f.name COLLATE catalog.vietnamese, f.id";
        if (sort.IsRelevance)
        {
            var bucket = primary.Count > 0
                ? $"(CASE WHEN {string.Join(" OR ", primary)} THEN 0 ELSE 1 END), "
                : string.Empty;
            return bucket + tiebreak;
        }

        var column = sort.Field switch
        {
            SearchSortField.Name => "f.name COLLATE catalog.vietnamese",
            SearchSortField.Title => "f.title COLLATE catalog.vietnamese",
            SearchSortField.ImportDate => "fm.imported_at",
            SearchSortField.AirDate => "f.air_at",
            SearchSortField.Duration => "fm.duration_ms",
            SearchSortField.Format => "fm.format",
            SearchSortField.Status => "st.code",
            _ => "f.name COLLATE catalog.vietnamese",
        };
        var direction = sort.Direction == SearchSortDirection.Desc ? "DESC" : "ASC";
        return $"{column} {direction} NULLS LAST, {tiebreak}";
    }

    private static DateTimeOffset? AsUtc(DateTime? value) =>
        value is { } v ? new DateTimeOffset(DateTime.SpecifyKind(v, DateTimeKind.Utc)) : null;
}
