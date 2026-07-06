using AudioMam.Domain.Identity;
using AudioMam.Domain.Shell.ValueObjects;

namespace AudioMam.Domain.Shell;

/// <summary>
/// Aggregate root: a named, user-owned snapshot of the shell arrangement (dock layout + toolbar;
/// theme excluded — specs/013 Clarifications). The built-in default workspace is deliberately NOT
/// an aggregate: it is a client-side constant, so it can never be renamed, deleted, or overwritten
/// (FR-006 holds by construction). <see cref="UpdatedAt"/> tracks content changes (name/snapshot);
/// the default marker is metadata and does not touch it.
/// </summary>
public sealed class Workspace
{
    /// <summary>Per-user workspace cap (FR — limits): generous headroom over the expected "tens".</summary>
    public const int MaxPerUser = 50;

    public WorkspaceId Id { get; }
    public UserId OwnerId { get; }
    public WorkspaceName Name { get; private set; }
    public WorkspaceSnapshot Snapshot { get; private set; }
    public bool IsDefault { get; private set; }
    public DateTimeOffset CreatedAt { get; }
    public DateTimeOffset UpdatedAt { get; private set; }

    private Workspace(
        WorkspaceId id, WorkspaceName name, UserId ownerId, WorkspaceSnapshot snapshot,
        bool isDefault, DateTimeOffset createdAt, DateTimeOffset updatedAt)
    {
        Id = id;
        Name = name;
        OwnerId = ownerId;
        Snapshot = snapshot;
        IsDefault = isDefault;
        CreatedAt = createdAt;
        UpdatedAt = updatedAt;
    }

    /// <summary>Save the current arrangement as a new named workspace (FR-002).</summary>
    public static Workspace Create(WorkspaceName name, UserId owner, WorkspaceSnapshot snapshot, DateTimeOffset now)
        => new(WorkspaceId.New(), name, owner, snapshot, isDefault: false, createdAt: now, updatedAt: now);

    /// <summary>Rebuild a Workspace from persisted state (Infrastructure rehydration only).</summary>
    public static Workspace Reconstitute(
        WorkspaceId id, WorkspaceName name, UserId ownerId, WorkspaceSnapshot snapshot,
        bool isDefault, DateTimeOffset createdAt, DateTimeOffset updatedAt)
        => new(id, name, ownerId, snapshot, isDefault, createdAt, updatedAt);

    public void Rename(WorkspaceName newName, DateTimeOffset now)
    {
        Name = newName;
        UpdatedAt = now;
    }

    /// <summary>Update-in-place save: replace the stored arrangement with the current one (FR-002).</summary>
    public void ReplaceSnapshot(WorkspaceSnapshot snapshot, DateTimeOffset now)
    {
        Snapshot = snapshot;
        UpdatedAt = now;
    }

    public void MarkDefault() => IsDefault = true;

    public void ClearDefault() => IsDefault = false;
}
