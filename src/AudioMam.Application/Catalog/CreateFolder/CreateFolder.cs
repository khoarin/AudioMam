using AudioMam.Application.Abstractions;
using AudioMam.Application.Catalog.Mapping;
using AudioMam.Domain.Catalog;
using AudioMam.Domain.Catalog.Ports;
using AudioMam.Domain.Catalog.ValueObjects;
using AudioMam.Domain.Identity;

namespace AudioMam.Application.Catalog.CreateFolder;

public sealed record CreateFolderCommand(Guid OwnerId, string Name, Guid? ParentId, bool IsPersonal);

/// <summary>Creates a root or child folder, enforcing name uniqueness (FR-006), depth (FR-017),
/// and — for children — the write right on the parent (FR-013).</summary>
public sealed class CreateFolderHandler(IFolderRepository folders, IFolderAccessEvaluator access, IUnitOfWork uow)
{
    public async Task<FolderDto> ExecuteAsync(CreateFolderCommand cmd, CancellationToken ct)
    {
        var name = FolderName.Create(cmd.Name);
        var owner = new UserId(cmd.OwnerId);

        Folder? parent = null;
        if (cmd.ParentId is { } parentId)
        {
            parent = await folders.GetAsync(new FolderId(parentId), ct)
                     ?? throw new FolderNotFoundException(parentId);

            var rights = await access.GetEffectiveRightsAsync(owner, parent, ct);
            if (!rights.Contains(AccessRight.Browse))
                throw new FolderNotFoundException(parentId);
            if (!rights.Contains(AccessRight.Write))
                throw new AccessDeniedException(parentId);
        }

        if (await folders.ExistsWithNameAsync(parent?.Id, name.ComparisonKey, ct))
            throw new DuplicateFolderNameException(name.Value);

        var folder = parent is null
            ? Folder.CreateRoot(name, owner, cmd.IsPersonal)
            : Folder.CreateChild(parent, name, owner);

        await folders.AddAsync(folder, ct);
        await uow.SaveChangesAsync(ct);

        return folder.ToDto();
    }
}
