using AudioMam.Domain.Identity;
using AudioMam.Domain.Shell.Ports;

namespace AudioMam.Application.Shell.GetActiveWorkspace;

public sealed record GetActiveWorkspaceQuery(Guid OwnerId);

/// <summary>The per-user last-active pointer (FR-007/FR-013); Unset when never recorded.</summary>
public sealed class GetActiveWorkspaceHandler(IWorkspaceRepository workspaces)
{
    public async Task<WorkspaceUiStateDto> ExecuteAsync(GetActiveWorkspaceQuery query, CancellationToken ct)
    {
        var state = await workspaces.GetUiStateAsync(new UserId(query.OwnerId), ct);
        return new WorkspaceUiStateDto(state.ActiveWorkspaceId?.Value, state.ActiveIsBuiltin, state.BrowserDisplayMode);
    }
}
