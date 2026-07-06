using AudioMam.Application.Catalog;
using AudioMam.Domain.Catalog;
using AudioMam.Domain.Catalog.Ports;
using AudioMam.Domain.Catalog.ValueObjects;
using Dapper;
using Npgsql;

namespace AudioMam.Infrastructure.Persistence;

/// <summary>
/// Dapper adapter for the <see cref="ICategoryRepository"/> port. The partial unique sibling
/// indexes (<c>ux_categories_*</c>) are the concurrency backstop for FR-008 — a race loser
/// surfaces as <see cref="DuplicateCategoryNameException"/>.
/// </summary>
public sealed class CategoryRepository(CatalogSession session) : ICategoryRepository
{
    private sealed class CategoryRow
    {
        public Guid Id { get; set; }
        public string Name { get; set; } = string.Empty;
        public Guid? ParentId { get; set; }
        public int Depth { get; set; }
        public bool IsSystem { get; set; }
    }

    private static Category Map(CategoryRow r) => Category.Reconstitute(
        new CategoryId(r.Id), CategoryName.Create(r.Name),
        r.ParentId is { } p ? new CategoryId(p) : null, r.Depth, r.IsSystem);

    private const string SelectColumns =
        "id AS Id, name AS Name, parent_id AS ParentId, depth AS Depth, is_system AS IsSystem";

    public async Task<Category?> GetAsync(CategoryId id, CancellationToken ct)
    {
        var conn = await session.GetConnectionAsync(ct);
        var row = await conn.QuerySingleOrDefaultAsync<CategoryRow>(new CommandDefinition(
            $"SELECT {SelectColumns} FROM catalog.categories WHERE id = @id",
            new { id = id.Value }, session.Transaction, cancellationToken: ct));
        return row is null ? null : Map(row);
    }

    public async Task<bool> ExistsWithNameAsync(CategoryId? parentId, string comparisonKey, CancellationToken ct)
    {
        var conn = await session.GetConnectionAsync(ct);
        var sql = parentId is null
            ? "SELECT EXISTS (SELECT 1 FROM catalog.categories WHERE parent_id IS NULL AND name_key = @key)"
            : "SELECT EXISTS (SELECT 1 FROM catalog.categories WHERE parent_id = @parent AND name_key = @key)";
        return await conn.ExecuteScalarAsync<bool>(new CommandDefinition(
            sql, new { parent = parentId?.Value, key = comparisonKey }, session.Transaction, cancellationToken: ct));
    }

    public async Task<bool> HasChildrenAsync(CategoryId id, CancellationToken ct)
    {
        var conn = await session.GetConnectionAsync(ct);
        return await conn.ExecuteScalarAsync<bool>(new CommandDefinition(
            "SELECT EXISTS (SELECT 1 FROM catalog.categories WHERE parent_id = @id)",
            new { id = id.Value }, session.Transaction, cancellationToken: ct));
    }

    public async Task<bool> IsReferencedByLiveFilesAsync(CategoryId id, CancellationToken ct)
    {
        var conn = await session.GetConnectionAsync(ct);
        return await conn.ExecuteScalarAsync<bool>(new CommandDefinition(
            "SELECT EXISTS (SELECT 1 FROM catalog.files WHERE category_id = @id AND is_deleted = false)",
            new { id = id.Value }, session.Transaction, cancellationToken: ct));
    }

    public async Task<IReadOnlyList<Category>> GetAllAsync(CancellationToken ct)
    {
        var conn = await session.GetConnectionAsync(ct);
        var rows = await conn.QueryAsync<CategoryRow>(new CommandDefinition(
            $"SELECT {SelectColumns} FROM catalog.categories ORDER BY depth, name",
            transaction: session.Transaction, cancellationToken: ct));
        return rows.Select(Map).ToList();
    }

    public async Task AddAsync(Category category, CancellationToken ct)
    {
        var tx = await session.BeginTransactionAsync(ct);
        try
        {
            await tx.Connection!.ExecuteAsync(new CommandDefinition(
                "INSERT INTO catalog.categories (id, name, name_key, parent_id, depth, is_system) " +
                "VALUES (@id, @name, @nameKey, @parentId, @depth, @isSystem)",
                new
                {
                    id = category.Id.Value,
                    name = category.Name.Value,
                    nameKey = category.Name.ComparisonKey,
                    parentId = category.ParentId?.Value,
                    depth = category.Depth,
                    isSystem = category.IsSystem,
                },
                tx, cancellationToken: ct));
        }
        catch (PostgresException ex) when (
            ex.SqlState == PostgresErrorCodes.UniqueViolation
            && ex.ConstraintName is "ux_categories_parent_namekey" or "ux_categories_root_namekey")
        {
            throw new DuplicateCategoryNameException(category.Name.Value);
        }
    }

    public async Task UpdateAsync(Category category, CancellationToken ct)
    {
        var tx = await session.BeginTransactionAsync(ct);
        try
        {
            await tx.Connection!.ExecuteAsync(new CommandDefinition(
                "UPDATE catalog.categories SET name = @name, name_key = @nameKey WHERE id = @id",
                new { id = category.Id.Value, name = category.Name.Value, nameKey = category.Name.ComparisonKey },
                tx, cancellationToken: ct));
        }
        catch (PostgresException ex) when (
            ex.SqlState == PostgresErrorCodes.UniqueViolation
            && ex.ConstraintName is "ux_categories_parent_namekey" or "ux_categories_root_namekey")
        {
            throw new DuplicateCategoryNameException(category.Name.Value);
        }
    }

    public async Task DeleteAsync(CategoryId id, CancellationToken ct)
    {
        var tx = await session.BeginTransactionAsync(ct);
        await tx.Connection!.ExecuteAsync(new CommandDefinition(
            "DELETE FROM catalog.categories WHERE id = @id",
            new { id = id.Value }, tx, cancellationToken: ct));
    }
}
