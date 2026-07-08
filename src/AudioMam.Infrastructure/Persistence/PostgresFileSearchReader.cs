using AudioMam.Application.Abstractions;
using Dapper;

namespace AudioMam.Infrastructure.Persistence;

/// <summary>
/// PostgreSQL adapter for full-text search (feature 021, research §2/§3). Matches each folded term
/// (<c>catalog.f_unaccent</c>) as a SUBSTRING against the V8 normalized columns — trigram-GIN
/// accelerated — ANDing all terms (FR-003/FR-003a/FR-007). Visibility is applied here from the
/// folder-id sets the use case computed: a file appears only if its folder is browsable; detail
/// fields (title/description/author/editor/source/keywords) match, and the title is returned, only
/// where the folder is readable (FR-009). Name/title matches rank above body-only matches (FR-004).
/// Fetches <c>limit + 1</c> so the use case can report "more exists" (FR-012). This is the swap seam:
/// an Elasticsearch adapter would implement the same <see cref="IFileSearchReader"/> port (research §6).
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
    }

    public async Task<IReadOnlyList<SearchHit>> SearchAsync(
        IReadOnlyList<string> terms,
        IReadOnlySet<Guid> browsableFolderIds,
        IReadOnlySet<Guid> readableFolderIds,
        int limit,
        CancellationToken ct)
    {
        if (terms.Count == 0 || browsableFolderIds.Count == 0)
            return [];

        var parameters = new DynamicParameters();
        parameters.Add("browsable", browsableFolderIds.ToArray());
        parameters.Add("readable", readableFolderIds.ToArray());
        parameters.Add("lim", limit + 1);

        // One AND-ed clause per term; each may match the name (browse) or, only where readable, any
        // detail field / keyword. `primary` flags name/title matches for the ranking bucket (FR-004).
        var termClauses = new List<string>(terms.Count);
        var primaryClauses = new List<string>(terms.Count);
        for (var i = 0; i < terms.Count; i++)
        {
            var name = $"t{i}";
            parameters.Add(name, terms[i]);
            var pat = $"('%' || catalog.f_unaccent(@{name}) || '%')";

            termClauses.Add($"""
                (f.search_name LIKE {pat}
                 OR (f.folder_id = ANY(@readable) AND (
                     f.search_title LIKE {pat} OR f.search_description LIKE {pat}
                     OR f.search_author LIKE {pat} OR f.search_editor LIKE {pat}
                     OR f.search_source LIKE {pat}
                     OR EXISTS (SELECT 1 FROM catalog.file_keywords k
                                WHERE k.file_id = f.id AND k.search_keyword LIKE {pat}))))
                """);
            primaryClauses.Add(
                $"f.search_name LIKE {pat} OR (f.folder_id = ANY(@readable) AND f.search_title LIKE {pat})");
        }

        var sql = $"""
            SELECT f.id AS Id, f.folder_id AS FolderId, fo.name AS FolderPath, f.name AS Name,
                   CASE WHEN f.folder_id = ANY(@readable) THEN f.title END AS Title,
                   (f.folder_id = ANY(@readable)) AS DetailPermitted
            FROM catalog.files f
            JOIN catalog.folders fo ON fo.id = f.folder_id
            WHERE f.is_deleted = false
              AND f.folder_id = ANY(@browsable)
              AND {string.Join(" AND ", termClauses)}
            ORDER BY (CASE WHEN {string.Join(" OR ", primaryClauses)} THEN 0 ELSE 1 END),
                     f.name COLLATE catalog.vietnamese, f.id
            LIMIT @lim
            """;

        var conn = await session.GetConnectionAsync(ct);
        var rows = await conn.QueryAsync<Row>(new CommandDefinition(
            sql, parameters, session.Transaction, cancellationToken: ct));

        return rows.Select(r => new SearchHit(
            r.Id, r.FolderId, r.FolderPath, r.Name, r.Title, r.DetailPermitted)).ToList();
    }
}
