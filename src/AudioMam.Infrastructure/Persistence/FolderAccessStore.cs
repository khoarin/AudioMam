using AudioMam.Domain.Catalog.Ports;
using AudioMam.Domain.Catalog.ValueObjects;
using AudioMam.Domain.Identity;
using Dapper;

namespace AudioMam.Infrastructure.Persistence;

/// <summary>
/// Dapper adapter for the folder access-grant ports (FR-011). The ancestor chain is read with one
/// recursive CTE ordered folder → root, matching the policy's first-explicit-level-decides
/// evaluation (research §4). Rights persist as four boolean columns.
/// </summary>
public sealed class FolderAccessStore(CatalogSession session) : IFolderAccessReader, IFolderAccessWriter
{
    private sealed class GrantRow
    {
        public Guid FolderId { get; set; }
        public Guid GroupId { get; set; }
        public bool CanBrowse { get; set; }
        public bool CanRead { get; set; }
        public bool CanWrite { get; set; }
        public bool CanDelete { get; set; }
        public int Level { get; set; }
    }

    private static AccessGrant Map(GrantRow r)
    {
        var rights = new List<AccessRight>(4);
        if (r.CanBrowse) rights.Add(AccessRight.Browse);
        if (r.CanRead) rights.Add(AccessRight.Read);
        if (r.CanWrite) rights.Add(AccessRight.Write);
        if (r.CanDelete) rights.Add(AccessRight.Delete);
        return AccessGrant.Create(new GroupId(r.GroupId), rights);
    }

    public async Task<IReadOnlyCollection<AccessGrant>> GetGrantsAsync(FolderId folder, CancellationToken ct)
    {
        var conn = await session.GetConnectionAsync(ct);
        var rows = await conn.QueryAsync<GrantRow>(new CommandDefinition(
            "SELECT folder_id AS FolderId, group_id AS GroupId, can_browse AS CanBrowse, " +
            "can_read AS CanRead, can_write AS CanWrite, can_delete AS CanDelete, 0 AS Level " +
            "FROM catalog.folder_access_grants WHERE folder_id = @id",
            new { id = folder.Value }, session.Transaction, cancellationToken: ct));
        return rows.Select(Map).ToList();
    }

    public async Task<IReadOnlyList<IReadOnlyCollection<AccessGrant>>> GetGrantsChainAsync(
        FolderId folder, CancellationToken ct)
    {
        const string sql = """
            WITH RECURSIVE chain AS (
                SELECT id, parent_id, 0 AS level FROM catalog.folders WHERE id = @id
                UNION ALL
                SELECT f.id, f.parent_id, c.level + 1 FROM catalog.folders f JOIN chain c ON f.id = c.parent_id
            )
            SELECT c.level AS Level, g.folder_id AS FolderId, g.group_id AS GroupId,
                   g.can_browse AS CanBrowse, g.can_read AS CanRead,
                   g.can_write AS CanWrite, g.can_delete AS CanDelete
            FROM chain c
            JOIN catalog.folder_access_grants g ON g.folder_id = c.id
            ORDER BY c.level
            """;
        var conn = await session.GetConnectionAsync(ct);
        var rows = (await conn.QueryAsync<GrantRow>(new CommandDefinition(
            sql, new { id = folder.Value }, session.Transaction, cancellationToken: ct))).ToList();

        // One element per folder level that carries any explicit grants, ordered folder → root.
        return rows
            .GroupBy(r => r.Level)
            .OrderBy(g => g.Key)
            .Select(g => (IReadOnlyCollection<AccessGrant>)g.Select(Map).ToList())
            .ToList();
    }

    public async Task ReplaceAsync(FolderId folder, IReadOnlyCollection<AccessGrant> grants, CancellationToken ct)
    {
        var tx = await session.BeginTransactionAsync(ct);
        await tx.Connection!.ExecuteAsync(new CommandDefinition(
            "DELETE FROM catalog.folder_access_grants WHERE folder_id = @id",
            new { id = folder.Value }, tx, cancellationToken: ct));

        foreach (var grant in grants)
        {
            await tx.Connection!.ExecuteAsync(new CommandDefinition(
                "INSERT INTO catalog.folder_access_grants " +
                "(folder_id, group_id, can_browse, can_read, can_write, can_delete) " +
                "VALUES (@folderId, @groupId, @browse, @read, @write, @delete)",
                new
                {
                    folderId = folder.Value,
                    groupId = grant.Group.Value,
                    browse = grant.Rights.Contains(AccessRight.Browse),
                    read = grant.Rights.Contains(AccessRight.Read),
                    write = grant.Rights.Contains(AccessRight.Write),
                    delete = grant.Rights.Contains(AccessRight.Delete),
                },
                tx, cancellationToken: ct));
        }
    }
}
