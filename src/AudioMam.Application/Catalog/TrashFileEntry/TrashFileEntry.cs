using AudioMam.Application.Abstractions;
using AudioMam.Domain.Catalog;
using AudioMam.Domain.Catalog.Ports;
using AudioMam.Domain.Catalog.ValueObjects;
using AudioMam.Domain.Identity;

namespace AudioMam.Application.Catalog.TrashFileEntry;

/// <summary>`Confirm` (feature 032 US4, Q11) acknowledges the virtual-EDL-reference WARNING and
/// bypasses only that check — the link/status hard blocks always apply.</summary>
public sealed record TrashFileEntryCommand(Guid FileId, Guid ActorId, bool Confirm = false);

/// <summary>
/// Soft-deletes a single live file to the recoverable trash (feature 017 US3, FR-009). Requires
/// the delete right on the file's folder (clarified mapping); the file's owner is always allowed.
/// A root file that is linked into other folders cannot be trashed until its links are removed
/// (FR-010) — the clarified deletion constraint, enforced here. Since Sprint 11 (feature 018
/// FR-006) a file carrying a protected status (seed: OnAir) is also refused — the status-based
/// constraint 017 deferred.
/// </summary>
public sealed class TrashFileEntryHandler(
    IFileEntryRepository files,
    IFileLinkRepository links,
    IFolderRepository folders,
    IFolderAccessEvaluator access,
    IReferenceDataReader references,
    IFileEdlRepository edl,
    IFileHistoryRepository history,
    IUnitOfWork uow,
    TimeProvider clock)
{
    public async Task ExecuteAsync(TrashFileEntryCommand cmd, CancellationToken ct)
    {
        var file = await files.GetAsync(new FileId(cmd.FileId), ct)
                   ?? throw new FileEntryNotFoundException(cmd.FileId);

        var actor = new UserId(cmd.ActorId);
        if (actor != file.OwnerId)
        {
            var folder = await folders.GetAsync(file.FolderId, ct)
                         ?? throw new FileEntryNotFoundException(cmd.FileId);
            var rights = await access.GetEffectiveRightsAsync(actor, folder, ct);
            if (!rights.Contains(AccessRight.Browse))
                throw new FileEntryNotFoundException(cmd.FileId);
            if (!rights.Contains(AccessRight.Delete))
                throw new AccessDeniedException(folder.Id.Value);
        }

        if (await links.HasAnyForFileAsync(file.Id, ct))
            throw new FileLinkedException(cmd.FileId);

        if (await references.GetStatusAsync(file.StatusId, ct) is { IsProtected: true } protectedStatus)
            throw new StatusProtectedException(cmd.FileId, protectedStatus.Code);

        // Feature 032 US4 (Q11): a source a live virtual EDL still references WARNS (409) — the
        // user confirms to proceed (no silent break, no hard block); a later reopen reports the
        // missing source. `Confirm` bypasses ONLY this check.
        if (!cmd.Confirm && await edl.HasReferencesToFileAsync(file.Id, ct))
        {
            var referrers = await edl.ListReferencingAsync(file.Id, ct);
            throw new FileReferencedByEdlException(
                cmd.FileId, referrers.Select(r => (r.FileId.Value, r.Name)).ToArray());
        }

        var now = clock.GetUtcNow();
        file.MarkDeleted(now);
        await files.UpdateAsync(file, ct);
        await history.AppendAsync(FileHistoryEntry.Trashed(file.Id, actor, now), ct);
        await uow.SaveChangesAsync(ct);
    }
}
