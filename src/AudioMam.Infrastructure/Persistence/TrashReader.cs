using AudioMam.Application.Abstractions;
using Dapper;

namespace AudioMam.Infrastructure.Persistence;

/// <summary>Dapper read-model adapter for the trash (Sprint 10 US3). Lists every soft-deleted file
/// joined to its original folder (including a soft-deleted folder, so the name still shows and the
/// use case can refuse restore), most recently trashed first.</summary>
public sealed class TrashReader(CatalogSession session) : ITrashReader
{
    private sealed class TrashRow
    {
        public Guid FileId { get; set; }
        public string Name { get; set; } = string.Empty;
        public string? Title { get; set; }
        public Guid OwnerId { get; set; }
        public Guid OriginalFolderId { get; set; }
        public string OriginalFolderName { get; set; } = string.Empty;
        public bool OriginalFolderLive { get; set; }
        public DateTime DeletedAt { get; set; }
        public bool HasMedia { get; set; }
    }

    public async Task<IReadOnlyList<TrashListing>> ListAllAsync(CancellationToken ct)
    {
        var conn = await session.GetConnectionAsync(ct);
        var rows = await conn.QueryAsync<TrashRow>(new CommandDefinition(
            "SELECT f.id AS FileId, f.name AS Name, f.title AS Title, f.owner_id AS OwnerId, " +
            "f.folder_id AS OriginalFolderId, fo.name AS OriginalFolderName, " +
            "(fo.is_deleted = false) AS OriginalFolderLive, f.deleted_at AS DeletedAt, " +
            "(m.file_id IS NOT NULL) AS HasMedia " +
            "FROM catalog.files f " +
            "JOIN catalog.folders fo ON fo.id = f.folder_id " +
            "LEFT JOIN catalog.file_media m ON m.file_id = f.id " +
            "WHERE f.is_deleted = true " +
            "ORDER BY f.deleted_at DESC, f.id",
            cancellationToken: ct));
        return rows.Select(r => new TrashListing(
            r.FileId, r.Name, r.Title, r.OwnerId, r.OriginalFolderId, r.OriginalFolderName,
            r.OriginalFolderLive,
            new DateTimeOffset(DateTime.SpecifyKind(r.DeletedAt, DateTimeKind.Utc)), r.HasMedia)).ToList();
    }
}
