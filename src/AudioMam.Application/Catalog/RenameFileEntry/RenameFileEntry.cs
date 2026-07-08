using AudioMam.Application.Abstractions;
using AudioMam.Application.Catalog.Mapping;
using AudioMam.Domain.Catalog;
using AudioMam.Domain.Catalog.Ports;
using AudioMam.Domain.Catalog.ValueObjects;
using AudioMam.Domain.Identity;

namespace AudioMam.Application.Catalog.RenameFileEntry;

public sealed record RenameFileEntryCommand(Guid FileId, string NewName, Guid ActorId);

/// <summary>
/// Renames a file entry's unique name (feature 017 US1, FR-001/FR-002) — the title is not touched
/// (clarification). Requires the write right on the file's folder (FR-012); the file's owner is
/// always allowed. The new name must be free in the whole shown-name uniqueness domain: live file
/// names AND link shown-names in the file's own folder, plus every folder currently holding a link
/// to this file (research D2). A same-key rename (casing/diacritics fix) is a no-op, not a conflict.
/// </summary>
public sealed class RenameFileEntryHandler(
    IFileEntryRepository files,
    IFileLinkRepository links,
    IFolderRepository folders,
    IFolderAccessEvaluator access,
    IFileHistoryRepository history,
    IUnitOfWork uow,
    TimeProvider clock)
{
    public async Task<FileDto> ExecuteAsync(RenameFileEntryCommand cmd, CancellationToken ct)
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
            if (!rights.Contains(AccessRight.Write))
                throw new AccessDeniedException(folder.Id.Value);
        }

        var name = FileName.Create(cmd.NewName);

        if (name.ComparisonKey != file.Name.ComparisonKey)
        {
            if (await files.ExistsShownNameAsync(file.FolderId, name.ComparisonKey, ct)
                || await links.HasShownNameCollisionInLinkFoldersAsync(file.Id, name.ComparisonKey, ct))
            {
                throw new DuplicateFileNameException(name.Value);
            }
        }

        var previous = file.Name.Value;
        file.Rename(name);
        await files.UpdateAsync(file, ct);
        // Feature 018 FR-008: a rename is a recorded metadata change — its own kind, with the
        // previous and new value; a verbatim no-change rename records nothing.
        if (!string.Equals(previous, name.Value, StringComparison.Ordinal))
        {
            await history.AppendAsync(
                FileHistoryEntry.Renamed(file.Id, actor, clock.GetUtcNow(), previous, name.Value), ct);
        }
        await uow.SaveChangesAsync(ct);

        return file.ToDto();
    }
}
