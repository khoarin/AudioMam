using AudioMam.Application.Abstractions;
using AudioMam.Domain.Catalog.Ports;
using AudioMam.Domain.Catalog.ValueObjects;
using AudioMam.Domain.Identity;

namespace AudioMam.Application.Catalog.DeleteFolder;

public sealed record DeleteFolderCommand(Guid FolderId, Guid ActorId);

/// <summary>Soft-deletes a folder and its descendants as one unit (FR-004, recoverable);
/// requires the delete right (FR-013).</summary>
public sealed class DeleteFolderHandler(
    IFolderRepository folders, IFileLinkRepository links, IFolderAccessEvaluator access,
    IUnitOfWork uow, TimeProvider clock)
{
    public async Task ExecuteAsync(DeleteFolderCommand cmd, CancellationToken ct)
    {
        var id = new FolderId(cmd.FolderId);
        var folder = await folders.GetAsync(id, ct) ?? throw new FolderNotFoundException(cmd.FolderId);

        var rights = await access.GetEffectiveRightsAsync(new UserId(cmd.ActorId), folder, ct);
        if (!rights.Contains(AccessRight.Browse))
            throw new FolderNotFoundException(cmd.FolderId);
        if (!rights.Contains(AccessRight.Delete))
            throw new AccessDeniedException(cmd.FolderId);

        // Feature 017 D4: refuse if any file inside the subtree is linked OUTSIDE it — the cascade
        // would orphan those links, which the clarified "no broken links" invariant forbids. Links
        // wholly inside the subtree die with it (removed in the same transaction).
        if (await links.HasLinksOutsideSubtreeAsync(id, ct))
            throw new FolderContainsLinkedFilesException(cmd.FolderId);

        await links.RemoveInsideSubtreeAsync(id, ct);
        await folders.SoftDeleteSubtreeAsync(id, clock.GetUtcNow(), ct);
        await uow.SaveChangesAsync(ct);
    }
}
