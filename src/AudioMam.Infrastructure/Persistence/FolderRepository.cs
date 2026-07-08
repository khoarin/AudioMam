using AudioMam.Domain.Catalog;
using AudioMam.Domain.Catalog.Ports;
using AudioMam.Domain.Catalog.ValueObjects;
using AudioMam.Domain.Identity;
using Dapper;

namespace AudioMam.Infrastructure.Persistence;

/// <summary>
/// Dapper adapter for the <see cref="IFolderRepository"/> port (raw SQL stays in Infrastructure;
/// the Domain remains persistence-ignorant). All reads exclude soft-deleted rows; writes flow
/// through the scoped <see cref="CatalogSession"/> transaction so the use case commits atomically.
/// </summary>
public sealed class FolderRepository(CatalogSession session) : IFolderRepository
{
    // Mutable POCO for Dapper column→property mapping (positional records can't bind the nullable
    // parent_id / timestamptz columns reliably). Mapped to the Folder aggregate via Reconstitute.
    private sealed class FolderRow
    {
        public Guid Id { get; set; }
        public string Name { get; set; } = string.Empty;
        public Guid? ParentId { get; set; }
        public Guid OwnerId { get; set; }
        public bool IsPersonal { get; set; }
        public int Depth { get; set; }
        public bool IsDeleted { get; set; }
        public DateTime? DeletedAt { get; set; }
    }

    private static Folder Map(FolderRow r) => Folder.Reconstitute(
        new FolderId(r.Id), FolderName.Create(r.Name), r.ParentId is { } p ? new FolderId(p) : null,
        new UserId(r.OwnerId), r.IsPersonal, r.Depth, r.IsDeleted,
        r.DeletedAt is { } d ? new DateTimeOffset(DateTime.SpecifyKind(d, DateTimeKind.Utc)) : null);

    private const string SelectColumns =
        "id AS Id, name AS Name, parent_id AS ParentId, owner_id AS OwnerId, " +
        "is_personal AS IsPersonal, depth AS Depth, is_deleted AS IsDeleted, deleted_at AS DeletedAt";

    public async Task<Folder?> GetAsync(FolderId id, CancellationToken ct)
    {
        var conn = await session.GetConnectionAsync(ct);
        var row = await conn.QuerySingleOrDefaultAsync<FolderRow>(new CommandDefinition(
            $"SELECT {SelectColumns} FROM catalog.folders WHERE id = @id AND is_deleted = false",
            new { id = id.Value }, session.Transaction, cancellationToken: ct));
        return row is null ? null : Map(row);
    }

    public async Task<bool> ExistsWithNameAsync(FolderId? parentId, string comparisonKey, CancellationToken ct)
    {
        var conn = await session.GetConnectionAsync(ct);
        var sql = parentId is null
            ? "SELECT EXISTS (SELECT 1 FROM catalog.folders WHERE parent_id IS NULL AND name_key = @key AND is_deleted = false)"
            : "SELECT EXISTS (SELECT 1 FROM catalog.folders WHERE parent_id = @parent AND name_key = @key AND is_deleted = false)";
        return await conn.ExecuteScalarAsync<bool>(new CommandDefinition(
            sql, new { parent = parentId?.Value, key = comparisonKey }, session.Transaction, cancellationToken: ct));
    }

    public async Task<IReadOnlyList<Folder>> GetChildrenAsync(FolderId parentId, CancellationToken ct)
    {
        var conn = await session.GetConnectionAsync(ct);
        var rows = await conn.QueryAsync<FolderRow>(new CommandDefinition(
            // Vietnamese-aware ordering (feature 016): the V5 collation + id tiebreaker, like files.
            $"SELECT {SelectColumns} FROM catalog.folders WHERE parent_id = @parent AND is_deleted = false " +
            "ORDER BY name COLLATE catalog.vietnamese, id",
            new { parent = parentId.Value }, session.Transaction, cancellationToken: ct));
        return rows.Select(Map).ToList();
    }

    public async Task<IReadOnlyList<Folder>> GetRootsAsync(UserId owner, CancellationToken ct)
    {
        var conn = await session.GetConnectionAsync(ct);
        var rows = await conn.QueryAsync<FolderRow>(new CommandDefinition(
            $"SELECT {SelectColumns} FROM catalog.folders " +
            "WHERE parent_id IS NULL AND owner_id = @owner AND is_deleted = false " +
            "ORDER BY name COLLATE catalog.vietnamese, id",
            new { owner = owner.Value }, session.Transaction, cancellationToken: ct));
        return rows.Select(Map).ToList();
    }

    public async Task<IReadOnlyList<Folder>> GetAllAsync(CancellationToken ct)
    {
        var conn = await session.GetConnectionAsync(ct);
        var rows = await conn.QueryAsync<FolderRow>(new CommandDefinition(
            $"SELECT {SelectColumns} FROM catalog.folders WHERE is_deleted = false",
            transaction: session.Transaction, cancellationToken: ct));
        return rows.Select(Map).ToList();
    }

    public async Task AddAsync(Folder folder, CancellationToken ct)
    {
        var tx = await session.BeginTransactionAsync(ct);
        await tx.Connection!.ExecuteAsync(new CommandDefinition(
            "INSERT INTO catalog.folders (id, name, name_key, parent_id, owner_id, is_personal, depth, is_deleted) " +
            "VALUES (@id, @name, @nameKey, @parentId, @ownerId, @isPersonal, @depth, false)",
            new
            {
                id = folder.Id.Value,
                name = folder.Name.Value,
                nameKey = folder.Name.ComparisonKey,
                parentId = folder.ParentId?.Value,
                ownerId = folder.OwnerId.Value,
                isPersonal = folder.IsPersonal,
                depth = folder.Depth,
            },
            tx, cancellationToken: ct));
    }

    public async Task UpdateAsync(Folder folder, CancellationToken ct)
    {
        var tx = await session.BeginTransactionAsync(ct);
        await tx.Connection!.ExecuteAsync(new CommandDefinition(
            "UPDATE catalog.folders SET name = @name, name_key = @nameKey WHERE id = @id AND is_deleted = false",
            new { id = folder.Id.Value, name = folder.Name.Value, nameKey = folder.Name.ComparisonKey },
            tx, cancellationToken: ct));
    }

    public async Task SoftDeleteSubtreeAsync(FolderId id, DateTimeOffset deletedAt, CancellationToken ct)
    {
        var tx = await session.BeginTransactionAsync(ct);

        // Recursive CTE: the folder + all descendant folders, marked soft-deleted as one unit (FR-004).
        const string markFolders = """
            WITH RECURSIVE subtree AS (
                SELECT id FROM catalog.folders WHERE id = @id
                UNION ALL
                SELECT f.id FROM catalog.folders f JOIN subtree s ON f.parent_id = s.id
            )
            UPDATE catalog.folders SET is_deleted = true, deleted_at = @deletedAt
            WHERE id IN (SELECT id FROM subtree) AND is_deleted = false
            """;
        await tx.Connection!.ExecuteAsync(new CommandDefinition(
            markFolders, new { id = id.Value, deletedAt }, tx, cancellationToken: ct));

        // Cascade to files in every folder of the subtree.
        const string markFiles = """
            WITH RECURSIVE subtree AS (
                SELECT id FROM catalog.folders WHERE id = @id
                UNION ALL
                SELECT f.id FROM catalog.folders f JOIN subtree s ON f.parent_id = s.id
            )
            UPDATE catalog.files SET is_deleted = true, deleted_at = @deletedAt
            WHERE folder_id IN (SELECT id FROM subtree) AND is_deleted = false
            """;
        await tx.Connection!.ExecuteAsync(new CommandDefinition(
            markFiles, new { id = id.Value, deletedAt }, tx, cancellationToken: ct));
    }
}
