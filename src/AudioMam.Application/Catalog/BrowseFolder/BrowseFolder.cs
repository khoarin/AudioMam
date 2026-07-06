using AudioMam.Application.Abstractions;
using AudioMam.Application.Catalog.Mapping;
using AudioMam.Domain.Catalog.Ports;
using AudioMam.Domain.Catalog.ValueObjects;
using AudioMam.Domain.Identity;

namespace AudioMam.Application.Catalog.BrowseFolder;

public sealed record BrowseFolderQuery(Guid FolderId, Guid ActorId);

/// <summary>Lists a folder's direct contents: child folders + live file entries (FR-004).
/// Requires the browse right; folders the actor may not see read as not-found (FR-013).</summary>
public sealed class BrowseFolderHandler(
    IFolderRepository folders, IFolderContentReader files, IFolderAccessEvaluator access)
{
    public async Task<FolderContentsDto> ExecuteAsync(BrowseFolderQuery query, CancellationToken ct)
    {
        var id = new FolderId(query.FolderId);
        var folder = await folders.GetAsync(id, ct) ?? throw new FolderNotFoundException(query.FolderId);

        var rights = await access.GetEffectiveRightsAsync(new UserId(query.ActorId), folder, ct);
        if (!rights.Contains(AccessRight.Browse))
            throw new FolderNotFoundException(query.FolderId);

        var children = await folders.GetChildrenAsync(id, ct);
        var fileEntries = await files.ListFilesAsync(query.FolderId, ct);
        return new FolderContentsDto(children.ToDtos(), fileEntries);
    }
}
