using AudioMam.Application.Abstractions;
using AudioMam.Application.Shell.Mapping;
using AudioMam.Domain.Identity;
using AudioMam.Domain.Shell.Ports;
using AudioMam.Domain.Shell.ValueObjects;

namespace AudioMam.Application.Shell.SetDefaultWorkspace;

public sealed record SetDefaultWorkspaceCommand(Guid OwnerId, Guid WorkspaceId);

/// <summary>Designates the user's default workspace (FR-007): the repository moves the single
/// per-user marker atomically (clears the previous holder, sets the new one). Idempotent.</summary>
public sealed class SetDefaultWorkspaceHandler(IWorkspaceRepository workspaces, IUnitOfWork uow)
{
    public async Task<WorkspaceSummaryDto> ExecuteAsync(SetDefaultWorkspaceCommand cmd, CancellationToken ct)
    {
        var owner = new UserId(cmd.OwnerId);
        var id = new WorkspaceId(cmd.WorkspaceId);

        var workspace = await workspaces.GetAsync(owner, id, ct)
            ?? throw new WorkspaceNotFoundException(cmd.WorkspaceId);

        await workspaces.SetDefaultAsync(owner, id, ct);
        await uow.SaveChangesAsync(ct);

        workspace.MarkDefault();
        return workspace.ToSummaryDto();
    }
}
