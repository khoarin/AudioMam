using AudioMam.Application.Shell.Mapping;
using AudioMam.Domain.Identity;
using AudioMam.Domain.Shell.Ports;
using AudioMam.Domain.Shell.ValueObjects;

namespace AudioMam.Application.Shell.GetWorkspace;

public sealed record GetWorkspaceQuery(Guid OwnerId, Guid WorkspaceId);

/// <summary>One workspace incl. its snapshot — fetched when switching or at sign-in (FR-004/FR-007).</summary>
public sealed class GetWorkspaceHandler(IWorkspaceRepository workspaces)
{
    public async Task<WorkspaceDto> ExecuteAsync(GetWorkspaceQuery query, CancellationToken ct)
    {
        var workspace = await workspaces.GetAsync(
                new UserId(query.OwnerId), new WorkspaceId(query.WorkspaceId), ct)
            ?? throw new WorkspaceNotFoundException(query.WorkspaceId);

        return workspace.ToDto();
    }
}
