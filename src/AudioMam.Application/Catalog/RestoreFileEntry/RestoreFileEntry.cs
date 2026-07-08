using AudioMam.Application.Abstractions;
using AudioMam.Application.Catalog.Mapping;
using AudioMam.Domain.Catalog;
using AudioMam.Domain.Catalog.Ports;
using AudioMam.Domain.Catalog.ValueObjects;
using AudioMam.Domain.Identity;

namespace AudioMam.Application.Catalog.RestoreFileEntry;

public sealed record RestoreFileEntryCommand(Guid FileId, Guid ActorId);

/// <summary>
/// Restores a trashed file to its original folder (feature 017 US3, FR-011). Requires the delete
/// right on the original folder (clarified mapping — the same right that governs trashing);
/// the file's owner is always allowed. Refused when the original folder is deleted, or when its
/// unique name is now taken by a live entry or a link's shown-name in that folder.
/// </summary>
public sealed class RestoreFileEntryHandler(
    IFileEntryRepository files,
    IFolderRepository folders,
    IFolderAccessEvaluator access,
    IFileHistoryRepository history,
    IUnitOfWork uow,
    TimeProvider clock)
{
    public async Task<FileDto> ExecuteAsync(RestoreFileEntryCommand cmd, CancellationToken ct)
    {
        var file = await files.GetIncludingDeletedAsync(new FileId(cmd.FileId), ct)
                   ?? throw new FileEntryNotFoundException(cmd.FileId);
        if (!file.IsDeleted)
            throw new FileEntryNotFoundException(cmd.FileId);

        // The original folder must be live to restore into it; a deleted folder blocks restore
        // (this also covers cascade-deleted files — folder gone until a folder-restore sprint).
        var folder = await folders.GetAsync(file.FolderId, ct)
                     ?? throw new RestoreFolderDeletedException(cmd.FileId);

        var actor = new UserId(cmd.ActorId);
        if (actor != file.OwnerId)
        {
            var rights = await access.GetEffectiveRightsAsync(actor, folder, ct);
            if (!rights.Contains(AccessRight.Browse))
                throw new FileEntryNotFoundException(cmd.FileId);
            if (!rights.Contains(AccessRight.Delete))
                throw new AccessDeniedException(folder.Id.Value);
        }

        if (await files.ExistsShownNameAsync(folder.Id, file.Name.ComparisonKey, ct))
            throw new DuplicateFileNameException(file.Name.Value);

        file.Restore();
        await files.UpdateAsync(file, ct);
        await history.AppendAsync(FileHistoryEntry.Restored(file.Id, actor, clock.GetUtcNow()), ct);
        await uow.SaveChangesAsync(ct);

        return file.ToDto();
    }
}
