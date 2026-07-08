using AudioMam.Domain.Identity;
using AudioMam.Domain.Search;
using AudioMam.Domain.Search.Ports;
using AudioMam.Domain.Search.ValueObjects;
using Dapper;

namespace AudioMam.Infrastructure.Persistence;

/// <summary>
/// Dapper adapter for the <see cref="ISearchHistoryRepository"/> port (Sprint 14, feature 022). Raw SQL
/// stays in Infrastructure. Rides the shared <see cref="CatalogSession"/>/unit of work. Every statement
/// is owner-scoped (FR-016). Ordinary PostgreSQL persistence, outside the search-engine swap seam.
/// </summary>
public sealed class SearchHistoryRepository(CatalogSession session) : ISearchHistoryRepository
{
    private sealed class HistoryRow
    {
        public Guid Id { get; set; }
        public Guid OwnerId { get; set; }
        public string Definition { get; set; } = string.Empty;
        public string QueryKey { get; set; } = string.Empty;
        public DateTime ExecutedAt { get; set; }
    }

    private static SearchHistoryEntry Map(HistoryRow r) => new(
        r.Id, new UserId(r.OwnerId), SearchDefinition.Create(r.Definition), r.QueryKey,
        new DateTimeOffset(DateTime.SpecifyKind(r.ExecutedAt, DateTimeKind.Utc)));

    private const string SelectColumns =
        "id AS Id, owner_id AS OwnerId, definition::text AS Definition, query_key AS QueryKey, executed_at AS ExecutedAt";

    public async Task<SearchHistoryEntry?> GetMostRecentAsync(UserId owner, CancellationToken ct)
    {
        var conn = await session.GetConnectionAsync(ct);
        var row = await conn.QuerySingleOrDefaultAsync<HistoryRow>(new CommandDefinition(
            $"SELECT {SelectColumns} FROM search.history WHERE owner_id = @owner ORDER BY executed_at DESC LIMIT 1",
            new { owner = owner.Value }, session.Transaction, cancellationToken: ct));
        return row is null ? null : Map(row);
    }

    public async Task AddAsync(SearchHistoryEntry entry, CancellationToken ct)
    {
        var tx = await session.BeginTransactionAsync(ct);
        await tx.Connection!.ExecuteAsync(new CommandDefinition(
            "INSERT INTO search.history (id, owner_id, definition, query_key, executed_at) " +
            "VALUES (@id, @ownerId, @definition::jsonb, @queryKey, @executedAt)",
            new
            {
                id = entry.Id,
                ownerId = entry.OwnerId.Value,
                definition = entry.Definition.Json,
                queryKey = entry.QueryKey,
                executedAt = entry.ExecutedAt,
            },
            tx, cancellationToken: ct));
    }

    public async Task TouchAsync(UserId owner, Guid id, DateTimeOffset executedAt, CancellationToken ct)
    {
        var tx = await session.BeginTransactionAsync(ct);
        await tx.Connection!.ExecuteAsync(new CommandDefinition(
            "UPDATE search.history SET executed_at = @executedAt WHERE id = @id AND owner_id = @owner",
            new { id, owner = owner.Value, executedAt }, tx, cancellationToken: ct));
    }

    public async Task PruneAsync(UserId owner, DateTimeOffset olderThan, CancellationToken ct)
    {
        var tx = await session.BeginTransactionAsync(ct);
        await tx.Connection!.ExecuteAsync(new CommandDefinition(
            "DELETE FROM search.history WHERE owner_id = @owner AND executed_at < @olderThan",
            new { owner = owner.Value, olderThan }, tx, cancellationToken: ct));
    }

    public async Task<IReadOnlyList<SearchHistoryEntry>> ListSinceAsync(
        UserId owner, DateTimeOffset since, CancellationToken ct)
    {
        var conn = await session.GetConnectionAsync(ct);
        var rows = await conn.QueryAsync<HistoryRow>(new CommandDefinition(
            $"SELECT {SelectColumns} FROM search.history " +
            "WHERE owner_id = @owner AND executed_at >= @since ORDER BY executed_at DESC",
            new { owner = owner.Value, since }, session.Transaction, cancellationToken: ct));
        return rows.Select(Map).ToList();
    }

    public async Task ClearAsync(UserId owner, CancellationToken ct)
    {
        var tx = await session.BeginTransactionAsync(ct);
        await tx.Connection!.ExecuteAsync(new CommandDefinition(
            "DELETE FROM search.history WHERE owner_id = @owner",
            new { owner = owner.Value }, tx, cancellationToken: ct));
    }
}
