using AudioMam.Application.Abstractions;
using AudioMam.Application.Catalog;
using Dapper;

namespace AudioMam.Infrastructure.Persistence;

/// <summary>Dapper read-model adapter for a folder's file entries (FR-002). Excludes soft-deleted
/// rows. Since Sprint 9: rows carry the nullable media properties (LEFT JOIN, FR-004) and list in
/// Vietnamese-aware alphabetical order — the V5 ICU collation with the id as a deterministic
/// tiebreaker (FR-001, clarified ordering).</summary>
public sealed class FolderContentReader(CatalogSession session) : IFolderContentReader
{
    private sealed class FileRow
    {
        public Guid Id { get; set; }
        public Guid FolderId { get; set; }
        public string Name { get; set; } = string.Empty;
        public string? Title { get; set; }
        public Guid OwnerId { get; set; }
        public Guid GroupId { get; set; }
        public Guid CategoryId { get; set; }
        public Guid StatusId { get; set; }
        public Guid? LinkId { get; set; }
        public string? Description { get; set; }
        public string? Author { get; set; }
        public string? Editor { get; set; }
        public string? Source { get; set; }
        public Guid? LanguageId { get; set; }
        public DateTime? AirAt { get; set; }
        public string[]? Keywords { get; set; }
        public string? Format { get; set; }
        public long? DurationMs { get; set; }
        public int? SampleRateHz { get; set; }
        public short? Channels { get; set; }
        public short? BitDepth { get; set; }
        public int? BitRateKbps { get; set; }
        public long? SizeBytes { get; set; }
        public string? SourceFileName { get; set; }
        public string Kind { get; set; } = "audio";
    }

    public async Task<IReadOnlyList<FileDto>> ListFilesAsync(Guid folderId, CancellationToken ct)
    {
        // The folder's own live files UNION the link appearances it holds (each carrying its ROOT
        // file's values + link_id, feature 017 D7). Both groups order together by the shown name in
        // the Vietnamese-aware collation, so the tree and all browser modes agree on one order.
        const string columns =
            "f.folder_id AS FolderId, f.name AS Name, f.title AS Title, f.owner_id AS OwnerId, " +
            "f.group_id AS GroupId, f.category_id AS CategoryId, f.status_id AS StatusId, " +
            "f.description AS Description, f.author AS Author, f.editor AS Editor, f.source AS Source, " +
            "f.language_id AS LanguageId, f.air_at AS AirAt, f.kind AS Kind, " +
            "(SELECT COALESCE(array_agg(k.keyword ORDER BY k.keyword), '{}') " +
            " FROM catalog.file_keywords k WHERE k.file_id = f.id) AS Keywords, " +
            "m.format AS Format, m.duration_ms AS DurationMs, m.sample_rate_hz AS SampleRateHz, " +
            "m.channels AS Channels, m.bit_depth AS BitDepth, m.bit_rate_kbps AS BitRateKbps, " +
            "m.size_bytes AS SizeBytes, m.source_file_name AS SourceFileName";

        var conn = await session.GetConnectionAsync(ct);
        var rows = await conn.QueryAsync<FileRow>(new CommandDefinition(
            "SELECT * FROM (" +
            $"  SELECT f.id AS Id, NULL::uuid AS LinkId, {columns} " +
            "  FROM catalog.files f LEFT JOIN catalog.file_media m ON m.file_id = f.id " +
            "  WHERE f.folder_id = @folderId AND f.is_deleted = false " +
            "  UNION ALL " +
            $"  SELECT f.id AS Id, l.id AS LinkId, {columns} " +
            "  FROM catalog.file_links l " +
            "  JOIN catalog.files f ON f.id = l.file_id AND f.is_deleted = false " +
            "  LEFT JOIN catalog.file_media m ON m.file_id = f.id " +
            "  WHERE l.folder_id = @folderId" +
            ") rows ORDER BY rows.Name COLLATE catalog.vietnamese, rows.Id",
            new { folderId }, session.Transaction, cancellationToken: ct));
        return rows.Select(r => new FileDto(
            r.Id, r.FolderId, r.Name, r.Title, r.OwnerId, r.GroupId, r.CategoryId, r.StatusId,
            r.Format is null
                ? null
                : new MediaDto(r.Format, r.DurationMs!.Value, r.SampleRateHz!.Value, r.Channels!.Value,
                    r.BitDepth, r.BitRateKbps, r.SizeBytes!.Value, r.SourceFileName!),
            r.LinkId,
            r.Description, r.Author, r.Editor, r.Source, r.LanguageId,
            r.AirAt is { } air ? new DateTimeOffset(DateTime.SpecifyKind(air, DateTimeKind.Utc)) : null,
            r.Keywords ?? [],
            Kind: r.Kind)).ToList();
    }
}
