using AudioMam.Domain.Identity;
using AudioMam.Domain.Shell.ValueObjects;

namespace AudioMam.Domain.Shell.Ports;

/// <summary>
/// Repository port for the <see cref="Workspace"/> aggregate and the per-user ui-state pointer
/// (declared in the Domain, §VII; Dapper adapter in Infrastructure). Every operation is
/// owner-scoped — a workspace is never visible to another user (FR-008).
/// </summary>
public interface IWorkspaceRepository
{
    Task<Workspace?> GetAsync(UserId owner, WorkspaceId id, CancellationToken ct);

    /// <summary>The owner's workspaces ordered by name (workspace selector listing, FR-004).</summary>
    Task<IReadOnlyList<Workspace>> ListAsync(UserId owner, CancellationToken ct);

    Task<int> CountAsync(UserId owner, CancellationToken ct);

    /// <summary>True if another workspace of this owner matches the case-insensitive
    /// <paramref name="comparisonKey"/>; <paramref name="excludeId"/> ignores the workspace being
    /// renamed/updated so it can keep its own name (FR-003).</summary>
    Task<bool> ExistsWithNameAsync(UserId owner, string comparisonKey, WorkspaceId? excludeId, CancellationToken ct);

    Task AddAsync(Workspace workspace, CancellationToken ct);

    /// <summary>Persist a mutated workspace (rename and/or replaced snapshot).</summary>
    Task UpdateAsync(Workspace workspace, CancellationToken ct);

    Task DeleteAsync(UserId owner, WorkspaceId id, CancellationToken ct);

    /// <summary>Move the owner's single default marker to this workspace atomically:
    /// clears the previous holder and sets the new one in one transaction (FR-007).</summary>
    Task SetDefaultAsync(UserId owner, WorkspaceId id, CancellationToken ct);

    /// <summary>The last-active pointer; <see cref="WorkspaceUiState.Unset"/> when never recorded.</summary>
    Task<WorkspaceUiState> GetUiStateAsync(UserId owner, CancellationToken ct);

    /// <summary>Upsert the last-active pointer (last completed write wins, FR-013).</summary>
    Task SetUiStateAsync(UserId owner, WorkspaceUiState state, CancellationToken ct);
}
