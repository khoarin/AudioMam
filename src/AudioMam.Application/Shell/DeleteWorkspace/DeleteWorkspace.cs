using AudioMam.Application.Abstractions;
using AudioMam.Domain.Identity;
using AudioMam.Domain.Shell.Ports;
using AudioMam.Domain.Shell.ValueObjects;

namespace AudioMam.Application.Shell.DeleteWorkspace;

public sealed record DeleteWorkspaceCommand(Guid OwnerId, Guid WorkspaceId);

/// <summary>Deletes a workspace permanently (no soft delete — FR-006). The ui-state pointer degrades
/// via the database's ON DELETE SET NULL; the client walks the fallback chain.</summary>
public sealed class DeleteWorkspaceHandler(IWorkspaceRepository workspaces, IUnitOfWork uow)
{
    public async Task ExecuteAsync(DeleteWorkspaceCommand cmd, CancellationToken ct)
    {
        var owner = new UserId(cmd.OwnerId);
        var id = new WorkspaceId(cmd.WorkspaceId);

        _ = await workspaces.GetAsync(owner, id, ct)
            ?? throw new WorkspaceNotFoundException(cmd.WorkspaceId);

        await workspaces.DeleteAsync(owner, id, ct);
        await uow.SaveChangesAsync(ct);
    }
}
