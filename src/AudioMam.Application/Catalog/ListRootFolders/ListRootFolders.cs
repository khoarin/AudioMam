using AudioMam.Application.Catalog.Mapping;
using AudioMam.Domain.Catalog.Ports;
using AudioMam.Domain.Identity;

namespace AudioMam.Application.Catalog.ListRootFolders;

public sealed record ListRootFoldersQuery(Guid OwnerId);

/// <summary>Lists the current user's non-deleted root folders — the folder tree's top level (FR-001).</summary>
public sealed class ListRootFoldersHandler(IFolderRepository folders)
{
    public async Task<IReadOnlyList<FolderDto>> ExecuteAsync(ListRootFoldersQuery query, CancellationToken ct)
    {
        var roots = await folders.GetRootsAsync(new UserId(query.OwnerId), ct);
        return roots.ToDtos();
    }
}
