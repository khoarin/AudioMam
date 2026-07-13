using AudioMam.Application.Abstractions;
using AudioMam.Domain.Catalog;
using AudioMam.Domain.Catalog.Ports;
using AudioMam.Domain.Catalog.ValueObjects;
using AudioMam.Domain.Identity;

namespace AudioMam.Application.Catalog.UpdateVirtualEdl;

public sealed record UpdateVirtualEdlCommand(
    Guid FileId, Guid ActorId, string Document, IReadOnlyCollection<Guid> ReferencedFileIds);

/// <summary>
/// Sprint 22 US4 (FR-012, Q8): re-save a reopened virtual EDL file IN PLACE — the same file gets a
/// new content version (document + client-supplied references replaced) and an <c>EdlUpdated</c>
/// history event. Requires the write right on the file's folder; refuses a non-EDL target and a
/// trashed file.
/// </summary>
public sealed class UpdateVirtualEdlHandler(
    IFileEntryRepository files,
    IFolderRepository folders,
    IFolderAccessEvaluator access,
    IFileEdlRepository edl,
    IFileHistoryRepository fileHistory,
    IUnitOfWork uow,
    TimeProvider clock)
{
    public async Task ExecuteAsync(UpdateVirtualEdlCommand cmd, CancellationToken ct)
    {
        var document = EdlDocument.Create(cmd.Document);
        var file = await files.GetAsync(new FileId(cmd.FileId), ct)
                   ?? throw new FileEntryNotFoundException(cmd.FileId);
        if (file.IsDeleted) throw new FileEntryNotFoundException(cmd.FileId);
        if (file.Kind != FileKind.Edl) throw new NotAnEdlFileException(cmd.FileId);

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

        var now = clock.GetUtcNow();
        await edl.UpsertDocumentAsync(file.Id, document, now, ct);
        await edl.ReplaceReferencesAsync(file.Id, cmd.ReferencedFileIds.Select(id => new FileId(id)).ToArray(), ct);
        await fileHistory.AppendAsync(FileHistoryEntry.EdlUpdated(file.Id, actor, now), ct);
        await uow.SaveChangesAsync(ct);
    }
}
