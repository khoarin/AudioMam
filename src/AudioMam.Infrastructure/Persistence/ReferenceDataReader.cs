using AudioMam.Domain.Catalog;
using AudioMam.Domain.Catalog.Ports;
using AudioMam.Domain.Catalog.ValueObjects;
using AudioMam.Domain.Identity;
using Dapper;

namespace AudioMam.Infrastructure.Persistence;

/// <summary>
/// Dapper adapter for <see cref="IReferenceDataReader"/> — existence checks and seeded defaults
/// over the V4 reference tables. The defaults come from the database (single source of truth),
/// not from constants baked into the application.
/// </summary>
public sealed class ReferenceDataReader(CatalogSession session) : IReferenceDataReader
{
    public async Task<bool> GroupExistsAsync(GroupId id, CancellationToken ct)
        => await ExistsAsync("SELECT EXISTS (SELECT 1 FROM identity.groups WHERE id = @id)", id.Value, ct);

    public async Task<bool> CategoryExistsAsync(CategoryId id, CancellationToken ct)
        => await ExistsAsync("SELECT EXISTS (SELECT 1 FROM catalog.categories WHERE id = @id)", id.Value, ct);

    public async Task<bool> StatusExistsAsync(StatusId id, CancellationToken ct)
        => await ExistsAsync("SELECT EXISTS (SELECT 1 FROM catalog.statuses WHERE id = @id)", id.Value, ct);

    public async Task<GroupId?> GetPrimaryGroupAsync(UserId user, CancellationToken ct)
    {
        var conn = await session.GetConnectionAsync(ct);
        var id = await conn.ExecuteScalarAsync<Guid?>(new CommandDefinition(
            "SELECT primary_group_id FROM identity.users WHERE id = @id",
            new { id = user.Value }, session.Transaction, cancellationToken: ct));
        return id is { } value ? new GroupId(value) : null;
    }

    public async Task<CategoryId> GetDefaultCategoryAsync(CancellationToken ct)
    {
        var conn = await session.GetConnectionAsync(ct);
        var id = await conn.ExecuteScalarAsync<Guid>(new CommandDefinition(
            "SELECT id FROM catalog.categories WHERE is_system = true AND parent_id IS NULL",
            transaction: session.Transaction, cancellationToken: ct));
        return new CategoryId(id);
    }

    public async Task<StatusId> GetInitialStatusAsync(CancellationToken ct)
    {
        var conn = await session.GetConnectionAsync(ct);
        var id = await conn.ExecuteScalarAsync<Guid>(new CommandDefinition(
            "SELECT id FROM catalog.statuses WHERE is_initial = true",
            transaction: session.Transaction, cancellationToken: ct));
        return new StatusId(id);
    }

    public async Task<IReadOnlyList<Status>> ListStatusesAsync(CancellationToken ct)
    {
        var conn = await session.GetConnectionAsync(ct);
        var rows = await conn.QueryAsync<StatusRow>(new CommandDefinition(
            "SELECT id AS Id, code AS Code, is_initial AS IsInitial, is_protected AS IsProtected " +
            "FROM catalog.statuses ORDER BY code",
            transaction: session.Transaction, cancellationToken: ct));
        return rows.Select(Map).ToList();
    }

    public async Task<Status?> GetStatusAsync(StatusId id, CancellationToken ct)
    {
        var conn = await session.GetConnectionAsync(ct);
        var row = await conn.QuerySingleOrDefaultAsync<StatusRow>(new CommandDefinition(
            "SELECT id AS Id, code AS Code, is_initial AS IsInitial, is_protected AS IsProtected " +
            "FROM catalog.statuses WHERE id = @id",
            new { id = id.Value }, session.Transaction, cancellationToken: ct));
        return row is null ? null : Map(row);
    }

    private static Status Map(StatusRow r) => new(new StatusId(r.Id), r.Code, r.IsInitial, r.IsProtected);

    private sealed class StatusRow
    {
        public Guid Id { get; set; }
        public string Code { get; set; } = string.Empty;
        public bool IsInitial { get; set; }
        public bool IsProtected { get; set; }
    }

    private async Task<bool> ExistsAsync(string sql, Guid id, CancellationToken ct)
    {
        var conn = await session.GetConnectionAsync(ct);
        return await conn.ExecuteScalarAsync<bool>(new CommandDefinition(
            sql, new { id }, session.Transaction, cancellationToken: ct));
    }
}
