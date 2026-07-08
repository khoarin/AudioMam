using System.Text.Json;
using AudioMam.Application.Abstractions;
using AudioMam.Application.Catalog;
using AudioMam.Domain.Catalog;
using AudioMam.Domain.Catalog.Ports;
using AudioMam.Domain.Catalog.ValueObjects;
using AudioMam.Domain.Identity;
using Dapper;

namespace AudioMam.Infrastructure.Persistence;

/// <summary>
/// Dapper adapter for the append-only <see cref="IFileHistoryRepository"/> port (feature 018,
/// V7 <c>catalog.file_history</c>). Appends ride the ambient session transaction so an entry
/// commits atomically with the change it describes (research §2); the JSONB detail is stored
/// verbatim as produced by the domain factories. There is no UPDATE or DELETE statement here
/// by design (FR-009).
/// </summary>
public sealed class FileHistoryRepository(CatalogSession session) : IFileHistoryRepository, IFileHistoryReader
{
    private sealed class HistoryRow
    {
        public Guid Id { get; set; }
        public Guid FileId { get; set; }
        public string Kind { get; set; } = string.Empty;
        public Guid ActorId { get; set; }
        public string? ActorName { get; set; }
        public DateTime OccurredAt { get; set; }
        public string Detail { get; set; } = "{}";
    }

    public async Task AppendAsync(FileHistoryEntry entry, CancellationToken ct)
    {
        var tx = await session.BeginTransactionAsync(ct);
        await tx.Connection!.ExecuteAsync(new CommandDefinition(
            "INSERT INTO catalog.file_history (id, file_id, kind, actor_id, occurred_at, detail) " +
            "VALUES (@id, @fileId, @kind, @actorId, @occurredAt, @detail::jsonb)",
            new
            {
                id = entry.Id,
                fileId = entry.FileId.Value,
                kind = FileHistoryEntry.ToWire(entry.Kind),
                actorId = entry.ActorId.Value,
                occurredAt = entry.OccurredAt,
                detail = entry.Detail,
            },
            tx, cancellationToken: ct));
    }

    public async Task<IReadOnlyList<FileHistoryEntry>> ListByFileAsync(FileId fileId, CancellationToken ct)
    {
        var conn = await session.GetConnectionAsync(ct);
        var rows = await conn.QueryAsync<HistoryRow>(new CommandDefinition(
            "SELECT id AS Id, file_id AS FileId, kind AS Kind, actor_id AS ActorId, " +
            "occurred_at AS OccurredAt, detail::text AS Detail " +
            "FROM catalog.file_history WHERE file_id = @fileId " +
            "ORDER BY occurred_at DESC, id DESC",
            new { fileId = fileId.Value }, session.Transaction, cancellationToken: ct));
        return rows.Select(r => FileHistoryEntry.Reconstitute(
            r.Id, new FileId(r.FileId), FileHistoryEntry.FromWire(r.Kind), new UserId(r.ActorId),
            new DateTimeOffset(DateTime.SpecifyKind(r.OccurredAt, DateTimeKind.Utc)), r.Detail)).ToList();
    }

    /// <summary>Read model (feature 018 US3): entries newest first with the actor's username
    /// resolved from identity — deleted/unknown actors degrade to the id string.</summary>
    public async Task<IReadOnlyList<FileHistoryEntryDto>> ListAsync(Guid fileId, CancellationToken ct)
    {
        var conn = await session.GetConnectionAsync(ct);
        var rows = await conn.QueryAsync<HistoryRow>(new CommandDefinition(
            "SELECT h.id AS Id, h.file_id AS FileId, h.kind AS Kind, h.actor_id AS ActorId, " +
            "u.username AS ActorName, h.occurred_at AS OccurredAt, h.detail::text AS Detail " +
            "FROM catalog.file_history h " +
            "LEFT JOIN identity.users u ON u.id = h.actor_id " +
            "WHERE h.file_id = @fileId ORDER BY h.occurred_at DESC, h.id DESC",
            new { fileId }, session.Transaction, cancellationToken: ct));
        return rows.Select(r => new FileHistoryEntryDto(
            r.Id, r.Kind, r.ActorId, r.ActorName ?? r.ActorId.ToString("D"),
            new DateTimeOffset(DateTime.SpecifyKind(r.OccurredAt, DateTimeKind.Utc)),
            ParseDetail(r.Detail))).ToList();
    }

    private static JsonElement ParseDetail(string detail)
    {
        using var document = JsonDocument.Parse(detail);
        return document.RootElement.Clone();
    }
}
