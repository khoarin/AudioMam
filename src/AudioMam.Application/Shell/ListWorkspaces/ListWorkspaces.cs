using AudioMam.Application.Shell.Mapping;
using AudioMam.Domain.Identity;
using AudioMam.Domain.Shell.Ports;

namespace AudioMam.Application.Shell.ListWorkspaces;

public sealed record ListWorkspacesQuery(Guid OwnerId);

/// <summary>The owner's workspaces as summaries (no snapshots) for the selector (FR-004).</summary>
public sealed class ListWorkspacesHandler(IWorkspaceRepository workspaces)
{
    public async Task<IReadOnlyList<WorkspaceSummaryDto>> ExecuteAsync(ListWorkspacesQuery query, CancellationToken ct)
    {
        var list = await workspaces.ListAsync(new UserId(query.OwnerId), ct);
        return list.Select(w => w.ToSummaryDto()).ToList();
    }
}
