using System.Text.Json;
using AudioMam.Domain.Shell;

namespace AudioMam.Application.Shell.Mapping;

/// <summary>Hand-written aggregate → DTO mappings (back-end §VI: domain types stay inside).</summary>
public static class WorkspaceMappings
{
    public static WorkspaceSummaryDto ToSummaryDto(this Workspace workspace) => new(
        workspace.Id.Value,
        workspace.Name.Value,
        workspace.IsDefault,
        workspace.UpdatedAt);

    public static WorkspaceDto ToDto(this Workspace workspace)
    {
        // Clone lets the JsonDocument be disposed while the element lives on in the DTO.
        using var document = JsonDocument.Parse(workspace.Snapshot.Json);
        return new WorkspaceDto(
            workspace.Id.Value,
            workspace.Name.Value,
            workspace.IsDefault,
            workspace.UpdatedAt,
            document.RootElement.Clone(),
            workspace.CreatedAt);
    }
}
