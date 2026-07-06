using AudioMam.Application.Abstractions;
using AudioMam.Application.Shell.Mapping;
using AudioMam.Domain.Identity;
using AudioMam.Domain.Shell;
using AudioMam.Domain.Shell.Ports;
using AudioMam.Domain.Shell.ValueObjects;

namespace AudioMam.Application.Shell.CreateWorkspace;

public sealed record CreateWorkspaceCommand(Guid OwnerId, string Name, string SnapshotJson);

/// <summary>Saves the current arrangement as a new named workspace (FR-002), enforcing the
/// per-user name uniqueness (FR-003) and the workspace cap.</summary>
public sealed class CreateWorkspaceHandler(IWorkspaceRepository workspaces, IUnitOfWork uow, TimeProvider clock)
{
    public async Task<WorkspaceDto> ExecuteAsync(CreateWorkspaceCommand cmd, CancellationToken ct)
    {
        var name = WorkspaceName.Create(cmd.Name);
        var snapshot = WorkspaceSnapshot.Create(cmd.SnapshotJson);
        var owner = new UserId(cmd.OwnerId);

        if (await workspaces.CountAsync(owner, ct) >= Workspace.MaxPerUser)
            throw new WorkspaceLimitReachedException(Workspace.MaxPerUser);

        if (await workspaces.ExistsWithNameAsync(owner, name.ComparisonKey, excludeId: null, ct))
            throw new DuplicateWorkspaceNameException(name.Value);

        var workspace = Workspace.Create(name, owner, snapshot, clock.GetUtcNow());

        await workspaces.AddAsync(workspace, ct);
        await uow.SaveChangesAsync(ct);

        return workspace.ToDto();
    }
}
