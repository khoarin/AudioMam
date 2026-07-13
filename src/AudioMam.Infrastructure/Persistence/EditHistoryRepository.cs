using AudioMam.Domain.Editor;
using AudioMam.Domain.Editor.Ports;
using AudioMam.Domain.Editor.ValueObjects;
using AudioMam.Domain.Identity;
using Dapper;

namespace AudioMam.Infrastructure.Persistence;

/// <summary>
/// Dapper adapter for the <see cref="IEditHistoryRepository"/> port (feature 029 US2). Raw SQL stays in
/// Infrastructure; the Domain stays persistence-ignorant. Rides the shared <see cref="CatalogSession"/>
/// / unit of work, so an appended audit commits with its export. Reads are owner-scoped via a join to
/// the parent edit. Mirrors the catalog <c>FileHistoryRepository</c>.
/// </summary>
public sealed class EditHistoryRepository(CatalogSession session) : IEditHistoryRepository
{
    private sealed class HistoryRow
    {
        public Guid Id { get; set; }
        public Guid EditId { get; set; }
        public string Kind { get; set; } = string.Empty;
        public Guid ActorId { get; set; }
        public string Detail { get; set; } = string.Empty;
        public DateTime CreatedAt { get; set; }
    }

    public async Task AppendAsync(EditHistoryEntry entry, CancellationToken ct)
    {
        var tx = await session.BeginTransactionAsync(ct);
        await tx.Connection!.ExecuteAsync(new CommandDefinition(
            "INSERT INTO editor.edit_history (id, edit_id, kind, actor_id, detail, created_at) " +
            "VALUES (@id, @editId, @kind, @actorId, @detail::jsonb, @createdAt)",
            new
            {
                id = entry.Id,
                editId = entry.EditId.Value,
                kind = EditHistoryEntry.ToWire(entry.Kind),
                actorId = entry.ActorId.Value,
                detail = entry.Detail,
                createdAt = entry.OccurredAt,
            },
            tx, cancellationToken: ct));
    }

    public async Task<IReadOnlyList<EditHistoryEntry>> ListAsync(UserId owner, EditId editId, CancellationToken ct)
    {
        var conn = await session.GetConnectionAsync(ct);
        var rows = await conn.QueryAsync<HistoryRow>(new CommandDefinition(
            "SELECT h.id AS Id, h.edit_id AS EditId, h.kind AS Kind, h.actor_id AS ActorId, " +
            "h.detail::text AS Detail, h.created_at AS CreatedAt " +
            "FROM editor.edit_history h JOIN editor.edits e ON e.id = h.edit_id " +
            "WHERE h.edit_id = @editId AND e.owner_id = @owner ORDER BY h.created_at DESC",
            new { editId = editId.Value, owner = owner.Value }, session.Transaction, cancellationToken: ct));
        return rows.Select(r => EditHistoryEntry.Reconstitute(
            r.Id, new EditId(r.EditId), EditHistoryEntry.FromWire(r.Kind), new UserId(r.ActorId),
            new DateTimeOffset(DateTime.SpecifyKind(r.CreatedAt, DateTimeKind.Utc)), r.Detail)).ToList();
    }
}
