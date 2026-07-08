using AudioMam.Application.Abstractions;
using AudioMam.Domain.Catalog;
using AudioMam.Domain.Catalog.Ports;
using AudioMam.Domain.Catalog.ValueObjects;
using AudioMam.Domain.Identity;

namespace AudioMam.Application.Catalog.CreateFileLink;

public sealed record CreateFileLinkCommand(Guid FileId, Guid FolderId, Guid ActorId);

/// <summary>
/// Links a file into another folder (feature 017 US5, FR-007). The link is an appearance only —
/// it resolves to the root file (FR-008). Rights (clarified mapping): read on the source folder +
/// write on the destination. Refused when the destination is the file's own folder, when the file
/// is already linked there, or when the root's shown name collides with a live entry or another
/// link there (a link always displays its root's name and never a diverging one).
/// </summary>
public sealed class CreateFileLinkHandler(
    IFileEntryRepository files,
    IFileLinkRepository links,
    IFolderRepository folders,
    IFolderAccessEvaluator access,
    IUnitOfWork uow,
    TimeProvider clock)
{
    public async Task<FileLinkDto> ExecuteAsync(CreateFileLinkCommand cmd, CancellationToken ct)
    {
        var file = await files.GetAsync(new FileId(cmd.FileId), ct)
                   ?? throw new FileEntryNotFoundException(cmd.FileId);

        var actor = new UserId(cmd.ActorId);
        if (actor != file.OwnerId)
        {
            var sourceFolder = await folders.GetAsync(file.FolderId, ct)
                               ?? throw new FileEntryNotFoundException(cmd.FileId);
            var sourceRights = await access.GetEffectiveRightsAsync(actor, sourceFolder, ct);
            if (!sourceRights.Contains(AccessRight.Read))
                throw new FileEntryNotFoundException(cmd.FileId);
        }

        var target = await folders.GetAsync(new FolderId(cmd.FolderId), ct)
                     ?? throw new FolderNotFoundException(cmd.FolderId);
        var targetRights = await access.GetEffectiveRightsAsync(actor, target, ct);
        if (!targetRights.Contains(AccessRight.Browse))
            throw new FolderNotFoundException(cmd.FolderId);
        if (!targetRights.Contains(AccessRight.Write))
            throw new AccessDeniedException(target.Id.Value);

        if (target.Id == file.FolderId)
            throw new SameFolderLinkException(cmd.FileId, cmd.FolderId);
        if (await links.FindAsync(file.Id, target.Id, ct) is not null)
            throw new DuplicateLinkException(cmd.FileId, cmd.FolderId);
        if (await files.ExistsShownNameAsync(target.Id, file.Name.ComparisonKey, ct))
            throw new DuplicateFileNameException(file.Name.Value);

        var link = FileLink.Create(file.Id, target.Id, actor, clock.GetUtcNow());
        await links.AddAsync(link, ct);
        await uow.SaveChangesAsync(ct);

        return new FileLinkDto(link.Id.Value, link.FileId.Value, link.FolderId.Value);
    }
}
