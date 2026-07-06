namespace AudioMam.Application.Shell;

/// <summary>Expected application failure: the requested workspace does not exist for this owner.</summary>
public sealed class WorkspaceNotFoundException(Guid workspaceId)
    : Exception($"Workspace '{workspaceId}' was not found.")
{
    public Guid WorkspaceId { get; } = workspaceId;
}

/// <summary>Expected application failure: the owner already has a workspace with this name (FR-003).</summary>
public sealed class DuplicateWorkspaceNameException(string name)
    : Exception($"A workspace named '{name}' already exists.")
{
    public string Name { get; } = name;
}

/// <summary>Expected application failure: the per-user workspace cap is reached.</summary>
public sealed class WorkspaceLimitReachedException(int limit)
    : Exception($"No more than {limit} workspaces may be kept per user.")
{
    public int Limit { get; } = limit;
}

/// <summary>Expected application failure: an update carrying neither a name nor a snapshot.</summary>
public sealed class InvalidWorkspaceUpdateException()
    : Exception("An update must carry a new name, a new snapshot, or both.");
