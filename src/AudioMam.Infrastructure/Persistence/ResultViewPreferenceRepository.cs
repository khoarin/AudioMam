using System.Text.Json;
using AudioMam.Domain.Identity;
using AudioMam.Domain.Search;
using AudioMam.Domain.Search.Ports;
using Dapper;

namespace AudioMam.Infrastructure.Persistence;

/// <summary>
/// Dapper adapter for the per-user <see cref="IResultViewPreferenceRepository"/> (Sprint 14, feature
/// 022). One row per user in <c>search.result_view_preference</c>; the view (columns + sort) is a small
/// jsonb envelope. Rides the shared <see cref="CatalogSession"/>/unit of work. Owner-scoped (FR-012).
/// </summary>
public sealed class ResultViewPreferenceRepository(CatalogSession session) : IResultViewPreferenceRepository
{
    // Serialized shape of the `view` jsonb column.
    private sealed record ViewJson(IReadOnlyList<string> Columns, string SortField, string SortDirection);

    public async Task<ResultViewPreference?> GetAsync(UserId owner, CancellationToken ct)
    {
        var conn = await session.GetConnectionAsync(ct);
        var json = await conn.ExecuteScalarAsync<string?>(new CommandDefinition(
            "SELECT view::text FROM search.result_view_preference WHERE owner_id = @owner",
            new { owner = owner.Value }, session.Transaction, cancellationToken: ct));

        if (json is null)
            return null;

        var view = JsonSerializer.Deserialize<ViewJson>(json)!;
        return new ResultViewPreference(view.Columns, view.SortField, view.SortDirection);
    }

    public async Task SetAsync(UserId owner, ResultViewPreference preference, CancellationToken ct)
    {
        var tx = await session.BeginTransactionAsync(ct);
        var json = JsonSerializer.Serialize(
            new ViewJson(preference.Columns, preference.SortField, preference.SortDirection));

        await tx.Connection!.ExecuteAsync(new CommandDefinition(
            "INSERT INTO search.result_view_preference (owner_id, view, updated_at) " +
            "VALUES (@owner, @view::jsonb, now()) " +
            "ON CONFLICT (owner_id) DO UPDATE SET view = @view::jsonb, updated_at = now()",
            new { owner = owner.Value, view = json }, tx, cancellationToken: ct));
    }
}
