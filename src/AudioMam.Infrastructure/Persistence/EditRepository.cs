using AudioMam.Domain.Editor;
using AudioMam.Domain.Editor.Ports;
using AudioMam.Domain.Editor.ValueObjects;
using AudioMam.Domain.Identity;
using Dapper;

namespace AudioMam.Infrastructure.Persistence;

/// <summary>
/// Dapper adapter for the <see cref="IEditRepository"/> port (Sprint 15, feature 023). Raw SQL stays in
/// Infrastructure; the Domain remains persistence-ignorant. Rides the shared <see cref="CatalogSession"/>
/// /unit of work. Every statement is owner-scoped (FR-016). Mirrors the search-profile repository; the
/// <c>ux_editor_edits_owner_namekey</c> index backs the upsert-on-name rule (FR-012).
/// </summary>
public sealed class EditRepository(CatalogSession session) : IEditRepository
{
    private sealed class EditRow
    {
        public Guid Id { get; set; }
        public Guid OwnerId { get; set; }
        public string Name { get; set; } = string.Empty;
        public string Document { get; set; } = string.Empty;
        public DateTime CreatedAt { get; set; }
        public DateTime UpdatedAt { get; set; }
    }

    private static Edit Map(EditRow r) => Edit.Reconstitute(
        new EditId(r.Id), new UserId(r.OwnerId), EditName.Create(r.Name),
        EditDocument.Create(r.Document), AsUtc(r.CreatedAt), AsUtc(r.UpdatedAt));

    private static DateTimeOffset AsUtc(DateTime value) => new(DateTime.SpecifyKind(value, DateTimeKind.Utc));

    private const string SelectColumns =
        "id AS Id, owner_id AS OwnerId, name AS Name, document::text AS Document, " +
        "created_at AS CreatedAt, updated_at AS UpdatedAt";

    public async Task<Edit?> GetAsync(UserId owner, EditId id, CancellationToken ct)
    {
        var conn = await session.GetConnectionAsync(ct);
        var row = await conn.QuerySingleOrDefaultAsync<EditRow>(new CommandDefinition(
            $"SELECT {SelectColumns} FROM editor.edits WHERE id = @id AND owner_id = @owner",
            new { id = id.Value, owner = owner.Value }, session.Transaction, cancellationToken: ct));
        return row is null ? null : Map(row);
    }

    public async Task<IReadOnlyList<Edit>> ListAsync(UserId owner, CancellationToken ct)
    {
        var conn = await session.GetConnectionAsync(ct);
        var rows = await conn.QueryAsync<EditRow>(new CommandDefinition(
            $"SELECT {SelectColumns} FROM editor.edits WHERE owner_id = @owner ORDER BY updated_at DESC, name",
            new { owner = owner.Value }, session.Transaction, cancellationToken: ct));
        return rows.Select(Map).ToList();
    }

    public async Task<int> CountAsync(UserId owner, CancellationToken ct)
    {
        var conn = await session.GetConnectionAsync(ct);
        return await conn.ExecuteScalarAsync<int>(new CommandDefinition(
            "SELECT COUNT(*) FROM editor.edits WHERE owner_id = @owner",
            new { owner = owner.Value }, session.Transaction, cancellationToken: ct));
    }

    public async Task<Edit?> FindByNameAsync(UserId owner, string comparisonKey, CancellationToken ct)
    {
        var conn = await session.GetConnectionAsync(ct);
        var row = await conn.QuerySingleOrDefaultAsync<EditRow>(new CommandDefinition(
            $"SELECT {SelectColumns} FROM editor.edits WHERE owner_id = @owner AND name_key = @key",
            new { owner = owner.Value, key = comparisonKey }, session.Transaction, cancellationToken: ct));
        return row is null ? null : Map(row);
    }

    public async Task<bool> ExistsWithNameAsync(
        UserId owner, string comparisonKey, EditId excludeId, CancellationToken ct)
    {
        var conn = await session.GetConnectionAsync(ct);
        return await conn.ExecuteScalarAsync<bool>(new CommandDefinition(
            "SELECT EXISTS (SELECT 1 FROM editor.edits " +
            "WHERE owner_id = @owner AND name_key = @key AND id <> @exclude)",
            new { owner = owner.Value, key = comparisonKey, exclude = excludeId.Value },
            session.Transaction, cancellationToken: ct));
    }

    public async Task AddAsync(Edit edit, CancellationToken ct)
    {
        var tx = await session.BeginTransactionAsync(ct);
        await tx.Connection!.ExecuteAsync(new CommandDefinition(
            "INSERT INTO editor.edits (id, owner_id, name, name_key, document, created_at, updated_at) " +
            "VALUES (@id, @ownerId, @name, @nameKey, @document::jsonb, @createdAt, @updatedAt)",
            Params(edit), tx, cancellationToken: ct));
    }

    public async Task UpdateAsync(Edit edit, CancellationToken ct)
    {
        var tx = await session.BeginTransactionAsync(ct);
        await tx.Connection!.ExecuteAsync(new CommandDefinition(
            "UPDATE editor.edits SET name = @name, name_key = @nameKey, document = @document::jsonb, " +
            "updated_at = @updatedAt WHERE id = @id AND owner_id = @ownerId",
            Params(edit), tx, cancellationToken: ct));
    }

    public async Task DeleteAsync(UserId owner, EditId id, CancellationToken ct)
    {
        var tx = await session.BeginTransactionAsync(ct);
        await tx.Connection!.ExecuteAsync(new CommandDefinition(
            "DELETE FROM editor.edits WHERE id = @id AND owner_id = @owner",
            new { id = id.Value, owner = owner.Value }, tx, cancellationToken: ct));
    }

    private static object Params(Edit edit) => new
    {
        id = edit.Id.Value,
        ownerId = edit.OwnerId.Value,
        name = edit.Name.Value,
        nameKey = edit.Name.ComparisonKey,
        document = edit.Document.Json,
        createdAt = edit.CreatedAt,
        updatedAt = edit.UpdatedAt,
    };
}
