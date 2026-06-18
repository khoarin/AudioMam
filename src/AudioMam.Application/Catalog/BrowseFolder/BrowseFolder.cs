using AudioMam.Application.Catalog.Mapping;
using AudioMam.Domain.Catalog.Ports;
using AudioMam.Domain.Catalog.ValueObjects;

namespace AudioMam.Application.Catalog.BrowseFolder;

public sealed record BrowseFolderQuery(Guid FolderId);

/// <summary>Lists a folder's direct contents (child folders + files; files arrive in Sprint 1 US2).</summary>
public sealed class BrowseFolderHandler(IFolderRepository folders)
{
    public async Task<FolderContentsDto> ExecuteAsync(BrowseFolderQuery query, CancellationToken ct)
    {
        var id = new FolderId(query.FolderId);
        _ = await folders.GetAsync(id, ct) ?? throw new FolderNotFoundException(query.FolderId);

        var children = await folders.GetChildrenAsync(id, ct);
        return new FolderContentsDto(children.ToDtos(), Array.Empty<FileDto>());
    }
}
