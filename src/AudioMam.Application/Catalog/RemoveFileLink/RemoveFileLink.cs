using AudioMam.Application.Abstractions;
using AudioMam.Domain.Catalog.Ports;
using AudioMam.Domain.Catalog.ValueObjects;
using AudioMam.Domain.Identity;

namespace AudioMam.Application.Catalog.RemoveFileLink;

public sealed record RemoveFileLinkCommand(Guid LinkId, Guid ActorId);

/// <summary>
/// Removes a link appearance (feature 017 US5, FR-008): only that appearance disappears; the root
/// file and any other links are untouched. Requires the write right on the folder holding the link
/// (clarified mapping); the folder's owner is always allowed.
/// </summary>
public sealed class RemoveFileLinkHandler(
    IFileLinkRepository links,
    IFolderRepository folders,
    IFolderAccessEvaluator access,
    IUnitOfWork uow)
{
    public async Task ExecuteAsync(RemoveFileLinkCommand cmd, CancellationToken ct)
    {
        var link = await links.GetAsync(new LinkId(cmd.LinkId), ct)
                   ?? throw new LinkNotFoundException(cmd.LinkId);

        var folder = await folders.GetAsync(link.FolderId, ct)
                     ?? throw new LinkNotFoundException(cmd.LinkId);

        var actor = new UserId(cmd.ActorId);
        if (actor != folder.OwnerId)
        {
            var rights = await access.GetEffectiveRightsAsync(actor, folder, ct);
            if (!rights.Contains(AccessRight.Browse))
                throw new LinkNotFoundException(cmd.LinkId);
            if (!rights.Contains(AccessRight.Write))
                throw new AccessDeniedException(folder.Id.Value);
        }

        await links.RemoveAsync(link.Id, ct);
        await uow.SaveChangesAsync(ct);
    }
}
