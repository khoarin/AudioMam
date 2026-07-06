using AudioMam.Application.Abstractions;
using AudioMam.Domain.Identity;
using AudioMam.Domain.Shell;
using AudioMam.Domain.Shell.Ports;
using AudioMam.Domain.Shell.ValueObjects;

namespace AudioMam.Application.Shell.SetActiveWorkspace;

public sealed record SetActiveWorkspaceCommand(Guid OwnerId, Guid? ActiveWorkspaceId, bool ActiveIsBuiltin);

/// <summary>Record the active selection after a successful client-side apply (FR-013 — last
/// completed write wins across concurrent sessions). Rejects pointers at missing workspaces.</summary>
public sealed class SetActiveWorkspaceHandler(IWorkspaceRepository workspaces, IUnitOfWork uow)
{
    public async Task ExecuteAsync(SetActiveWorkspaceCommand cmd, CancellationToken ct)
    {
        var owner = new UserId(cmd.OwnerId);

        WorkspaceId? activeId = null;
        if (cmd.ActiveWorkspaceId is { } id)
        {
            _ = await workspaces.GetAsync(owner, new WorkspaceId(id), ct)
                ?? throw new WorkspaceNotFoundException(id);
            activeId = new WorkspaceId(id);
        }

        await workspaces.SetUiStateAsync(owner, new WorkspaceUiState(activeId, cmd.ActiveIsBuiltin), ct);
        await uow.SaveChangesAsync(ct);
    }
}
