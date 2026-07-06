using AudioMam.Application.Abstractions;
using AudioMam.Application.Shell.Mapping;
using AudioMam.Domain.Identity;
using AudioMam.Domain.Shell.Ports;
using AudioMam.Domain.Shell.ValueObjects;

namespace AudioMam.Application.Shell.UpdateWorkspace;

public sealed record UpdateWorkspaceCommand(Guid OwnerId, Guid WorkspaceId, string? Name, string? SnapshotJson);

/// <summary>Update-in-place: rename and/or replace the snapshot (FR-002/FR-006 rename path).
/// Unsaved-changes semantics live client-side; the server persists exactly what is sent.</summary>
public sealed class UpdateWorkspaceHandler(IWorkspaceRepository workspaces, IUnitOfWork uow, TimeProvider clock)
{
    public async Task<WorkspaceDto> ExecuteAsync(UpdateWorkspaceCommand cmd, CancellationToken ct)
    {
        if (cmd.Name is null && cmd.SnapshotJson is null)
            throw new InvalidWorkspaceUpdateException();

        var owner = new UserId(cmd.OwnerId);
        var workspace = await workspaces.GetAsync(owner, new WorkspaceId(cmd.WorkspaceId), ct)
            ?? throw new WorkspaceNotFoundException(cmd.WorkspaceId);

        var now = clock.GetUtcNow();

        if (cmd.Name is not null)
        {
            var name = WorkspaceName.Create(cmd.Name);
            if (await workspaces.ExistsWithNameAsync(owner, name.ComparisonKey, workspace.Id, ct))
                throw new DuplicateWorkspaceNameException(name.Value);
            workspace.Rename(name, now);
        }

        if (cmd.SnapshotJson is not null)
            workspace.ReplaceSnapshot(WorkspaceSnapshot.Create(cmd.SnapshotJson), now);

        await workspaces.UpdateAsync(workspace, ct);
        await uow.SaveChangesAsync(ct);

        return workspace.ToDto();
    }
}
