using AudioMam.Application.Abstractions;
using AudioMam.Application.Catalog;
using Dapper;

namespace AudioMam.Infrastructure.Persistence;

/// <summary>Dapper read-model adapter for a folder's file entries (FR-002). Excludes soft-deleted
/// rows; the table is empty until file import lands in Sprint 4.</summary>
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
    }

    public async Task<IReadOnlyList<FileDto>> ListFilesAsync(Guid folderId, CancellationToken ct)
    {
        var conn = await session.GetConnectionAsync(ct);
        var rows = await conn.QueryAsync<FileRow>(new CommandDefinition(
            "SELECT id AS Id, folder_id AS FolderId, name AS Name, title AS Title, owner_id AS OwnerId, " +
            "group_id AS GroupId, category_id AS CategoryId, status_id AS StatusId " +
            "FROM catalog.files WHERE folder_id = @folderId AND is_deleted = false ORDER BY name",
            new { folderId }, session.Transaction, cancellationToken: ct));
        return rows.Select(r => new FileDto(
            r.Id, r.FolderId, r.Name, r.Title, r.OwnerId, r.GroupId, r.CategoryId, r.StatusId)).ToList();
    }
}
