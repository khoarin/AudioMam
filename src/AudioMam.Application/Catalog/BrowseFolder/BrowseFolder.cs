using AudioMam.Application.Abstractions;
using AudioMam.Application.Catalog.Mapping;
using AudioMam.Domain.Catalog.Ports;
using AudioMam.Domain.Catalog.ValueObjects;

namespace AudioMam.Application.Catalog.BrowseFolder;

public sealed record BrowseFolderQuery(Guid FolderId);

/// <summary>Lists a folder's direct contents: child folders + the file entries it contains
/// (by name, FR-002; the file read model is empty until import lands in Sprint 4).</summary>
public sealed class BrowseFolderHandler(IFolderRepository folders, IFolderContentReader files)
{
    public async Task<FolderContentsDto> ExecuteAsync(BrowseFolderQuery query, CancellationToken ct)
    {
        var id = new FolderId(query.FolderId);
        _ = await folders.GetAsync(id, ct) ?? throw new FolderNotFoundException(query.FolderId);

        var children = await folders.GetChildrenAsync(id, ct);
        var fileEntries = await files.ListFilesAsync(query.FolderId, ct);
        return new FolderContentsDto(children.ToDtos(), fileEntries);
    }
}
