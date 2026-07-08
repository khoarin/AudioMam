using AudioMam.Domain.Identity;
using AudioMam.Domain.Shell;
using AudioMam.Domain.Shell.Ports;
using AudioMam.Domain.Shell.ValueObjects;
using Dapper;

namespace AudioMam.Infrastructure.Persistence;

/// <summary>
/// Dapper adapter for the <see cref="IWorkspaceRepository"/> port (raw SQL stays in Infrastructure;
/// the Domain remains persistence-ignorant). Rides the same scoped <see cref="CatalogSession"/>
/// (one Postgres database) so a use case's writes commit atomically through the shared UnitOfWork.
/// Every statement is owner-scoped (FR-008).
/// </summary>
public sealed class WorkspaceRepository(CatalogSession session) : IWorkspaceRepository
{
    // Mutable POCO for Dapper column→property mapping; rehydrated via Workspace.Reconstitute.
    private sealed class WorkspaceRow
    {
        public Guid Id { get; set; }
        public Guid OwnerId { get; set; }
        public string Name { get; set; } = string.Empty;
        public string Snapshot { get; set; } = string.Empty;
        public bool IsDefault { get; set; }
        public DateTime CreatedAt { get; set; }
        public DateTime UpdatedAt { get; set; }
    }

    private static Workspace Map(WorkspaceRow r) => Workspace.Reconstitute(
        new WorkspaceId(r.Id), WorkspaceName.Create(r.Name), new UserId(r.OwnerId),
        WorkspaceSnapshot.Create(r.Snapshot), r.IsDefault,
        AsUtc(r.CreatedAt), AsUtc(r.UpdatedAt));

    private static DateTimeOffset AsUtc(DateTime value) =>
        new(DateTime.SpecifyKind(value, DateTimeKind.Utc));

    private const string SelectColumns =
        "id AS Id, owner_id AS OwnerId, name AS Name, snapshot::text AS Snapshot, " +
        "is_default AS IsDefault, created_at AS CreatedAt, updated_at AS UpdatedAt";

    public async Task<Workspace?> GetAsync(UserId owner, WorkspaceId id, CancellationToken ct)
    {
        var conn = await session.GetConnectionAsync(ct);
        var row = await conn.QuerySingleOrDefaultAsync<WorkspaceRow>(new CommandDefinition(
            $"SELECT {SelectColumns} FROM shell.workspaces WHERE id = @id AND owner_id = @owner",
            new { id = id.Value, owner = owner.Value }, session.Transaction, cancellationToken: ct));
        return row is null ? null : Map(row);
    }

    public async Task<IReadOnlyList<Workspace>> ListAsync(UserId owner, CancellationToken ct)
    {
        var conn = await session.GetConnectionAsync(ct);
        var rows = await conn.QueryAsync<WorkspaceRow>(new CommandDefinition(
            $"SELECT {SelectColumns} FROM shell.workspaces WHERE owner_id = @owner ORDER BY name",
            new { owner = owner.Value }, session.Transaction, cancellationToken: ct));
        return rows.Select(Map).ToList();
    }

    public async Task<int> CountAsync(UserId owner, CancellationToken ct)
    {
        var conn = await session.GetConnectionAsync(ct);
        return await conn.ExecuteScalarAsync<int>(new CommandDefinition(
            "SELECT COUNT(*) FROM shell.workspaces WHERE owner_id = @owner",
            new { owner = owner.Value }, session.Transaction, cancellationToken: ct));
    }

    public async Task<bool> ExistsWithNameAsync(
        UserId owner, string comparisonKey, WorkspaceId? excludeId, CancellationToken ct)
    {
        var conn = await session.GetConnectionAsync(ct);
        return await conn.ExecuteScalarAsync<bool>(new CommandDefinition(
            "SELECT EXISTS (SELECT 1 FROM shell.workspaces " +
            "WHERE owner_id = @owner AND name_key = @key AND (@exclude::uuid IS NULL OR id <> @exclude))",
            new { owner = owner.Value, key = comparisonKey, exclude = excludeId?.Value },
            session.Transaction, cancellationToken: ct));
    }

    public async Task AddAsync(Workspace workspace, CancellationToken ct)
    {
        var tx = await session.BeginTransactionAsync(ct);
        await tx.Connection!.ExecuteAsync(new CommandDefinition(
            "INSERT INTO shell.workspaces (id, owner_id, name, name_key, snapshot, is_default, created_at, updated_at) " +
            "VALUES (@id, @ownerId, @name, @nameKey, @snapshot::jsonb, @isDefault, @createdAt, @updatedAt)",
            new
            {
                id = workspace.Id.Value,
                ownerId = workspace.OwnerId.Value,
                name = workspace.Name.Value,
                nameKey = workspace.Name.ComparisonKey,
                snapshot = workspace.Snapshot.Json,
                isDefault = workspace.IsDefault,
                createdAt = workspace.CreatedAt,
                updatedAt = workspace.UpdatedAt,
            },
            tx, cancellationToken: ct));
    }

    public async Task UpdateAsync(Workspace workspace, CancellationToken ct)
    {
        var tx = await session.BeginTransactionAsync(ct);
        await tx.Connection!.ExecuteAsync(new CommandDefinition(
            "UPDATE shell.workspaces SET name = @name, name_key = @nameKey, snapshot = @snapshot::jsonb, " +
            "updated_at = @updatedAt WHERE id = @id AND owner_id = @ownerId",
            new
            {
                id = workspace.Id.Value,
                ownerId = workspace.OwnerId.Value,
                name = workspace.Name.Value,
                nameKey = workspace.Name.ComparisonKey,
                snapshot = workspace.Snapshot.Json,
                updatedAt = workspace.UpdatedAt,
            },
            tx, cancellationToken: ct));
    }

    public async Task DeleteAsync(UserId owner, WorkspaceId id, CancellationToken ct)
    {
        var tx = await session.BeginTransactionAsync(ct);
        await tx.Connection!.ExecuteAsync(new CommandDefinition(
            "DELETE FROM shell.workspaces WHERE id = @id AND owner_id = @owner",
            new { id = id.Value, owner = owner.Value }, tx, cancellationToken: ct));
    }

    public async Task SetDefaultAsync(UserId owner, WorkspaceId id, CancellationToken ct)
    {
        var tx = await session.BeginTransactionAsync(ct);

        // Move the single default marker atomically: clear the previous holder, set the new one.
        await tx.Connection!.ExecuteAsync(new CommandDefinition(
            "UPDATE shell.workspaces SET is_default = false WHERE owner_id = @owner AND is_default",
            new { owner = owner.Value }, tx, cancellationToken: ct));
        await tx.Connection!.ExecuteAsync(new CommandDefinition(
            "UPDATE shell.workspaces SET is_default = true WHERE id = @id AND owner_id = @owner",
            new { id = id.Value, owner = owner.Value }, tx, cancellationToken: ct));
    }

    public async Task<WorkspaceUiState> GetUiStateAsync(UserId owner, CancellationToken ct)
    {
        var conn = await session.GetConnectionAsync(ct);
        var row = await conn.QuerySingleOrDefaultAsync<(Guid? ActiveWorkspaceId, bool ActiveIsBuiltin, string? BrowserDisplayMode)?>(
            new CommandDefinition(
                "SELECT active_workspace_id, active_is_builtin, browser_display_mode " +
                "FROM shell.workspace_ui_state WHERE owner_id = @owner",
                new { owner = owner.Value }, session.Transaction, cancellationToken: ct));

        return row is { } state
            ? new WorkspaceUiState(
                state.ActiveWorkspaceId is { } id ? new WorkspaceId(id) : null,
                state.ActiveIsBuiltin,
                state.BrowserDisplayMode)
            : WorkspaceUiState.Unset;
    }

    public async Task SetUiStateAsync(UserId owner, WorkspaceUiState state, CancellationToken ct)
    {
        var tx = await session.BeginTransactionAsync(ct);
        await tx.Connection!.ExecuteAsync(new CommandDefinition(
            "INSERT INTO shell.workspace_ui_state (owner_id, active_workspace_id, active_is_builtin, browser_display_mode, updated_at) " +
            "VALUES (@owner, @active, @builtin, @mode, now()) " +
            "ON CONFLICT (owner_id) DO UPDATE " +
            "SET active_workspace_id = @active, active_is_builtin = @builtin, browser_display_mode = @mode, updated_at = now()",
            new
            {
                owner = owner.Value,
                active = state.ActiveWorkspaceId?.Value,
                builtin = state.ActiveIsBuiltin,
                mode = state.BrowserDisplayMode,
            },
            tx, cancellationToken: ct));
    }
}
