using AudioMam.Application.Abstractions;
using AudioMam.Application.Catalog.Mapping;
using AudioMam.Domain.Catalog;
using AudioMam.Domain.Catalog.Ports;
using AudioMam.Domain.Catalog.ValueObjects;
using AudioMam.Domain.Identity;

namespace AudioMam.Application.Catalog.MoveFileEntry;

public sealed record MoveFileEntryCommand(Guid FileId, Guid TargetFolderId, Guid ActorId);

public sealed record MoveFileEntryResult(FileDto File, bool ReplacedLink);

/// <summary>
/// Moves a file entry to another folder (feature 017 US2, FR-003/FR-004): identity, metadata, and
/// media are preserved. Rights (clarified mapping): write on the source folder AND write on the
/// destination; the file's owner bypasses the source-side check, the destination folder's owner
/// bypasses the destination check (evaluator). Name collisions in the destination are refused —
/// EXCEPT when the colliding shown-name is a link to this very file: that redundant link is
/// removed atomically and the move completes (`ReplacedLink`, clarified auto-replace).
/// </summary>
public sealed class MoveFileEntryHandler(
    IFileEntryRepository files,
    IFileLinkRepository links,
    IFolderRepository folders,
    IFolderAccessEvaluator access,
    IFileHistoryRepository history,
    IUnitOfWork uow,
    TimeProvider clock)
{
    public async Task<MoveFileEntryResult> ExecuteAsync(MoveFileEntryCommand cmd, CancellationToken ct)
    {
        var file = await files.GetAsync(new FileId(cmd.FileId), ct)
                   ?? throw new FileEntryNotFoundException(cmd.FileId);

        // Loaded unconditionally: the history detail snapshots the source folder's name (018).
        var source = await folders.GetAsync(file.FolderId, ct)
                     ?? throw new FileEntryNotFoundException(cmd.FileId);

        var actor = new UserId(cmd.ActorId);
        if (actor != file.OwnerId)
        {
            var sourceRights = await access.GetEffectiveRightsAsync(actor, source, ct);
            if (!sourceRights.Contains(AccessRight.Browse))
                throw new FileEntryNotFoundException(cmd.FileId);
            if (!sourceRights.Contains(AccessRight.Write))
                throw new AccessDeniedException(source.Id.Value);
        }

        var target = await folders.GetAsync(new FolderId(cmd.TargetFolderId), ct)
                     ?? throw new FolderNotFoundException(cmd.TargetFolderId);
        var targetRights = await access.GetEffectiveRightsAsync(actor, target, ct);
        if (!targetRights.Contains(AccessRight.Browse))
            throw new FolderNotFoundException(cmd.TargetFolderId);
        if (!targetRights.Contains(AccessRight.Write))
            throw new AccessDeniedException(target.Id.Value);

        if (target.Id == file.FolderId)
            return new MoveFileEntryResult(file.ToDto(), ReplacedLink: false);

        var replacedLink = false;
        var key = file.Name.ComparisonKey;

        // Live file with the name → always refused.
        if (await files.ExistsWithNameAsync(target.Id, key, ct))
            throw new DuplicateFileNameException(file.Name.Value);

        // A link to THIS file in the destination is superseded by the arriving root (auto-replace);
        // its removal happens in the same transaction as the move.
        var ownLink = await links.FindAsync(file.Id, target.Id, ct);
        if (ownLink is not null)
        {
            await links.RemoveAsync(ownLink.Id, ct);
            replacedLink = true;
        }
        else if (await files.ExistsShownNameAsync(target.Id, key, ct))
        {
            // A link to a DIFFERENT root shows this name — refused like any collision.
            throw new DuplicateFileNameException(file.Name.Value);
        }

        file.MoveTo(target.Id);
        await files.UpdateAsync(file, ct);
        // Feature 018 FR-013: the move is recorded (the status never changes here — automatic
        // migration is Sprint 12). Folder names are snapshots at move time (analyze U1).
        await history.AppendAsync(FileHistoryEntry.Moved(
            file.Id, actor, clock.GetUtcNow(),
            source.Id, source.Name.Value, target.Id, target.Name.Value), ct);
        await uow.SaveChangesAsync(ct);

        return new MoveFileEntryResult(file.ToDto(), replacedLink);
    }
}
