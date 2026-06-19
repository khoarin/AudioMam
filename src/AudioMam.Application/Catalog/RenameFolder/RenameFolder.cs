using AudioMam.Application.Abstractions;
using AudioMam.Application.Catalog.Mapping;
using AudioMam.Domain.Catalog.Ports;
using AudioMam.Domain.Catalog.ValueObjects;

namespace AudioMam.Application.Catalog.RenameFolder;

public sealed record RenameFolderCommand(Guid FolderId, string NewName);

/// <summary>Renames a folder, enforcing the same name validity and sibling-uniqueness rules as
/// creation (FR-004/FR-006). The <c>Folder</c> aggregate's <c>Rename</c> method does the mutation.</summary>
public sealed class RenameFolderHandler(IFolderRepository folders, IUnitOfWork uow)
{
    public async Task<FolderDto> ExecuteAsync(RenameFolderCommand cmd, CancellationToken ct)
    {
        var id = new FolderId(cmd.FolderId);
        var folder = await folders.GetAsync(id, ct) ?? throw new FolderNotFoundException(cmd.FolderId);

        var name = FolderName.Create(cmd.NewName);

        // A rename to the same name (case/diacritics aside) is a no-op, not a duplicate conflict.
        if (name.ComparisonKey != folder.Name.ComparisonKey
            && await folders.ExistsWithNameAsync(folder.ParentId, name.ComparisonKey, ct))
        {
            throw new DuplicateFolderNameException(name.Value);
        }

        folder.Rename(name);
        await folders.UpdateAsync(folder, ct);
        await uow.SaveChangesAsync(ct);

        return folder.ToDto();
    }
}
