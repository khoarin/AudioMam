using AudioMam.Application.Abstractions;
using AudioMam.Application.Catalog.Mapping;
using AudioMam.Domain.Catalog;
using AudioMam.Domain.Catalog.Ports;
using AudioMam.Domain.Catalog.ValueObjects;
using AudioMam.Domain.Identity;

namespace AudioMam.Application.Catalog.ChangeFileStatus;

public sealed record ChangeFileStatusCommand(Guid FileId, Guid StatusId, Guid ActorId);

/// <summary>
/// Manually sets a file's lifecycle status (feature 018 US2, FR-005): free-form — any defined
/// status from any status (clarified; discipline comes from the audit trail, not transition
/// rules). Requires the write right on the file's folder (owner always allowed); trashed files
/// are immutable (FR-011). An effective change appends one <c>statusChanged</c> history entry
/// with the previous and new status (FR-007); setting the current status is a no-op that
/// records nothing.
/// </summary>
public sealed class ChangeFileStatusHandler(
    IFileEntryRepository files,
    IFolderRepository folders,
    IFolderAccessEvaluator access,
    IReferenceDataReader references,
    IFileHistoryRepository history,
    IUnitOfWork uow,
    TimeProvider clock)
{
    public async Task<FileDto> ExecuteAsync(ChangeFileStatusCommand cmd, CancellationToken ct)
    {
        var file = await files.GetIncludingDeletedAsync(new FileId(cmd.FileId), ct)
                   ?? throw new FileEntryNotFoundException(cmd.FileId);

        var actor = new UserId(cmd.ActorId);
        if (actor != file.OwnerId)
        {
            var folder = await folders.GetAsync(file.FolderId, ct)
                         ?? throw new FileEntryNotFoundException(cmd.FileId);
            var rights = await access.GetEffectiveRightsAsync(actor, folder, ct);
            if (!rights.Contains(AccessRight.Browse))
                throw new FileEntryNotFoundException(cmd.FileId);
            if (!rights.Contains(AccessRight.Write))
                throw new AccessDeniedException(folder.Id.Value);
        }

        if (file.IsDeleted)
            throw new FileTrashedException(cmd.FileId);

        var next = new StatusId(cmd.StatusId);
        _ = await references.GetStatusAsync(next, ct)
            ?? throw new UnknownReferenceException("status", cmd.StatusId);

        var previous = file.StatusId;
        if (previous == next)
            return file.ToDto();

        file.ChangeStatus(next);
        await files.UpdateMetadataAsync(file, ct);
        await history.AppendAsync(
            FileHistoryEntry.StatusChanged(file.Id, actor, clock.GetUtcNow(), previous, next), ct);
        await uow.SaveChangesAsync(ct);

        return file.ToDto();
    }
}
