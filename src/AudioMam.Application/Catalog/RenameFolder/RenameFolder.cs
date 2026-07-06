using AudioMam.Application.Abstractions;
using AudioMam.Application.Catalog.Mapping;
using AudioMam.Domain.Catalog.Ports;
using AudioMam.Domain.Catalog.ValueObjects;
using AudioMam.Domain.Identity;

namespace AudioMam.Application.Catalog.RenameFolder;

public sealed record RenameFolderCommand(Guid FolderId, string NewName, Guid ActorId);

/// <summary>Renames a folder, enforcing the same name validity and sibling-uniqueness rules as
/// creation (FR-004/FR-006) plus the write right (FR-013).</summary>
public sealed class RenameFolderHandler(IFolderRepository folders, IFolderAccessEvaluator access, IUnitOfWork uow)
{
    public async Task<FolderDto> ExecuteAsync(RenameFolderCommand cmd, CancellationToken ct)
    {
        var id = new FolderId(cmd.FolderId);
        var folder = await folders.GetAsync(id, ct) ?? throw new FolderNotFoundException(cmd.FolderId);

        var rights = await access.GetEffectiveRightsAsync(new UserId(cmd.ActorId), folder, ct);
        if (!rights.Contains(AccessRight.Browse))
            throw new FolderNotFoundException(cmd.FolderId);
        if (!rights.Contains(AccessRight.Write))
            throw new AccessDeniedException(cmd.FolderId);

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
