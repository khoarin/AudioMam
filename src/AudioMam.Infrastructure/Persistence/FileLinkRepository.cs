using AudioMam.Application.Catalog;
using AudioMam.Domain.Catalog;
using AudioMam.Domain.Catalog.Ports;
using AudioMam.Domain.Catalog.ValueObjects;
using AudioMam.Domain.Identity;
using Dapper;
using Npgsql;

namespace AudioMam.Infrastructure.Persistence;

/// <summary>
/// Dapper adapter for the <see cref="IFileLinkRepository"/> port (Sprint 10, feature 017,
/// V6 <c>catalog.file_links</c>). Link rows are hard rows; the unique index
/// <c>ux_file_links_file_folder</c> is the concurrency backstop for one-appearance-per-folder.
/// The subtree queries reuse the folder recursive-CTE shape from the delete cascade.
/// </summary>
public sealed class FileLinkRepository(CatalogSession session) : IFileLinkRepository
{
    private const string UniqueAppearanceIndex = "ux_file_links_file_folder";

    private const string SubtreeCte =
        "WITH RECURSIVE subtree AS (" +
        "  SELECT id FROM catalog.folders WHERE id = @root " +
        "  UNION ALL " +
        "  SELECT f.id FROM catalog.folders f JOIN subtree s ON f.parent_id = s.id) ";

    private sealed class LinkRow
    {
        public Guid Id { get; set; }
        public Guid FileId { get; set; }
        public Guid FolderId { get; set; }
        public DateTime CreatedAt { get; set; }
        public Guid CreatedBy { get; set; }
    }

    private static FileLink Map(LinkRow r) => FileLink.Reconstitute(
        new LinkId(r.Id), new FileId(r.FileId), new FolderId(r.FolderId),
        new DateTimeOffset(DateTime.SpecifyKind(r.CreatedAt, DateTimeKind.Utc)), new UserId(r.CreatedBy));

    private const string SelectColumns =
        "id AS Id, file_id AS FileId, folder_id AS FolderId, created_at AS CreatedAt, created_by AS CreatedBy";

    public async Task<FileLink?> GetAsync(LinkId id, CancellationToken ct)
    {
        var conn = await session.GetConnectionAsync(ct);
        var row = await conn.QuerySingleOrDefaultAsync<LinkRow>(new CommandDefinition(
            $"SELECT {SelectColumns} FROM catalog.file_links WHERE id = @id",
            new { id = id.Value }, session.Transaction, cancellationToken: ct));
        return row is null ? null : Map(row);
    }

    public async Task<FileLink?> FindAsync(FileId fileId, FolderId folderId, CancellationToken ct)
    {
        var conn = await session.GetConnectionAsync(ct);
        var row = await conn.QuerySingleOrDefaultAsync<LinkRow>(new CommandDefinition(
            $"SELECT {SelectColumns} FROM catalog.file_links WHERE file_id = @file AND folder_id = @folder",
            new { file = fileId.Value, folder = folderId.Value }, session.Transaction, cancellationToken: ct));
        return row is null ? null : Map(row);
    }

    public async Task<bool> HasAnyForFileAsync(FileId fileId, CancellationToken ct)
    {
        var conn = await session.GetConnectionAsync(ct);
        return await conn.ExecuteScalarAsync<bool>(new CommandDefinition(
            "SELECT EXISTS (SELECT 1 FROM catalog.file_links WHERE file_id = @file)",
            new { file = fileId.Value }, session.Transaction, cancellationToken: ct));
    }

    public async Task<bool> HasLinksOutsideSubtreeAsync(FolderId subtreeRoot, CancellationToken ct)
    {
        // A link "escapes" the subtree when its ROOT file lives inside but its appearance folder
        // lies outside — soft-deleting the subtree would orphan that appearance (research D4).
        var conn = await session.GetConnectionAsync(ct);
        return await conn.ExecuteScalarAsync<bool>(new CommandDefinition(
            SubtreeCte +
            "SELECT EXISTS (" +
            "  SELECT 1 FROM catalog.file_links l " +
            "  JOIN catalog.files rf ON rf.id = l.file_id " +
            "  WHERE rf.folder_id IN (SELECT id FROM subtree) " +
            "    AND rf.is_deleted = false " +
            "    AND l.folder_id NOT IN (SELECT id FROM subtree))",
            new { root = subtreeRoot.Value }, session.Transaction, cancellationToken: ct));
    }

    public async Task<bool> HasShownNameCollisionInLinkFoldersAsync(FileId rootId, string comparisonKey, CancellationToken ct)
    {
        // Renaming the root re-labels every folder holding a link to it; refuse when any of those
        // folders already shows the key — as a live file name or as another link's root name (D2).
        var conn = await session.GetConnectionAsync(ct);
        return await conn.ExecuteScalarAsync<bool>(new CommandDefinition(
            "SELECT EXISTS (" +
            "  SELECT 1 FROM catalog.file_links l " +
            "  WHERE l.file_id = @root AND (" +
            "    EXISTS (SELECT 1 FROM catalog.files f " +
            "            WHERE f.folder_id = l.folder_id AND f.name_key = @key " +
            "              AND f.is_deleted = false AND f.id <> @root) " +
            "    OR EXISTS (SELECT 1 FROM catalog.file_links l2 " +
            "               JOIN catalog.files rf ON rf.id = l2.file_id " +
            "               WHERE l2.folder_id = l.folder_id AND l2.file_id <> @root " +
            "                 AND rf.name_key = @key AND rf.is_deleted = false)))",
            new { root = rootId.Value, key = comparisonKey }, session.Transaction, cancellationToken: ct));
    }

    public async Task AddAsync(FileLink link, CancellationToken ct)
    {
        var tx = await session.BeginTransactionAsync(ct);
        await tx.SaveAsync("link_insert", ct);
        try
        {
            await tx.Connection!.ExecuteAsync(new CommandDefinition(
                "INSERT INTO catalog.file_links (id, file_id, folder_id, created_at, created_by) " +
                "VALUES (@id, @fileId, @folderId, @createdAt, @createdBy)",
                new
                {
                    id = link.Id.Value,
                    fileId = link.FileId.Value,
                    folderId = link.FolderId.Value,
                    createdAt = link.CreatedAt,
                    createdBy = link.CreatedBy.Value,
                },
                tx, cancellationToken: ct));
            await tx.ReleaseAsync("link_insert", ct);
        }
        catch (PostgresException ex) when (
            ex.SqlState == PostgresErrorCodes.UniqueViolation && ex.ConstraintName == UniqueAppearanceIndex)
        {
            await tx.RollbackAsync("link_insert", ct);
            throw new DuplicateLinkException(link.FileId.Value, link.FolderId.Value);
        }
    }

    public async Task RemoveAsync(LinkId id, CancellationToken ct)
    {
        var tx = await session.BeginTransactionAsync(ct);
        await tx.Connection!.ExecuteAsync(new CommandDefinition(
            "DELETE FROM catalog.file_links WHERE id = @id",
            new { id = id.Value }, tx, cancellationToken: ct));
    }

    public async Task RemoveInsideSubtreeAsync(FolderId subtreeRoot, CancellationToken ct)
    {
        var tx = await session.BeginTransactionAsync(ct);
        await tx.Connection!.ExecuteAsync(new CommandDefinition(
            SubtreeCte +
            "DELETE FROM catalog.file_links WHERE folder_id IN (SELECT id FROM subtree)",
            new { root = subtreeRoot.Value }, tx, cancellationToken: ct));
    }
}
