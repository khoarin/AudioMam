using AudioMam.Application.Abstractions;
using AudioMam.Application.Catalog.Mapping;
using AudioMam.Domain.Catalog;
using AudioMam.Domain.Catalog.Ports;
using AudioMam.Domain.Catalog.ValueObjects;
using AudioMam.Domain.Identity;

namespace AudioMam.Application.Catalog.SaveVirtualEdl;

/// <summary>`ReferencedFileIds` is CLIENT-SUPPLIED (Q11 — the server never parses the envelope).</summary>
public sealed record SaveVirtualEdlCommand(
    Guid FolderId, Guid OwnerId, string Name, string Document, IReadOnlyCollection<Guid> ReferencedFileIds);

/// <summary>
/// Sprint 22 US4 (FR-011): save the working edit as a NEW virtual EDL catalog file — a first-class
/// file (kind=edl, no media) whose content is the client-owned envelope stored verbatim.
/// Write-permission check like import; auto-uniquified name; `Created` history (Q7). Save-as-new
/// also lands here; the in-place re-save is <c>UpdateVirtualEdl</c> (Q8).
/// </summary>
public sealed class SaveVirtualEdlHandler(
    IFolderRepository folders,
    IFileEntryRepository files,
    IFileEdlRepository edl,
    IReferenceDataReader references,
    IFolderAccessEvaluator access,
    IFileHistoryRepository fileHistory,
    IUnitOfWork uow,
    TimeProvider clock)
{
    private const int MaxNameAttempts = 100;

    public async Task<FileDto> ExecuteAsync(SaveVirtualEdlCommand cmd, CancellationToken ct)
    {
        var owner = new UserId(cmd.OwnerId);
        var baseName = FileName.Create(cmd.Name);
        var document = EdlDocument.Create(cmd.Document); // well-formed + 32 KB (throws before any write)

        var folder = await folders.GetAsync(new FolderId(cmd.FolderId), ct)
                     ?? throw new FolderNotFoundException(cmd.FolderId);
        var rights = await access.GetEffectiveRightsAsync(owner, folder, ct);
        if (!rights.Contains(AccessRight.Browse))
            throw new FolderNotFoundException(cmd.FolderId);
        if (!rights.Contains(AccessRight.Write))
            throw new AccessDeniedException(cmd.FolderId);

        var group = await references.GetPrimaryGroupAsync(owner, ct)
                    ?? throw new UnknownReferenceException("group", owner.Value);
        var category = await references.GetDefaultCategoryAsync(ct);
        var status = await references.GetInitialStatusAsync(ct);

        var now = clock.GetUtcNow();
        var entry = await AddWithUniquifiedNameAsync(folder.Id, baseName, owner, group, category, status, ct);
        await edl.UpsertDocumentAsync(entry.Id, document, now, ct);
        await edl.ReplaceReferencesAsync(entry.Id, cmd.ReferencedFileIds.Select(id => new FileId(id)).ToArray(), ct);
        await fileHistory.AppendAsync(FileHistoryEntry.Created(entry.Id, owner, now), ct);
        await uow.SaveChangesAsync(ct);

        return entry.ToDto();
    }

    private async Task<FileEntry> AddWithUniquifiedNameAsync(
        FolderId folderId, FileName baseName, UserId owner,
        GroupId group, CategoryId category, StatusId status, CancellationToken ct)
    {
        for (var attempt = 1; attempt <= MaxNameAttempts; attempt++)
        {
            var candidate = attempt == 1 ? baseName : FileName.Create($"{baseName.Value} ({attempt})");
            if (await files.ExistsShownNameAsync(folderId, candidate.ComparisonKey, ct))
                continue;

            var entry = FileEntry.CreateVirtualEdl(folderId, candidate, owner, title: null, group, category, status);
            try
            {
                await files.AddAsync(entry, ct);
                return entry;
            }
            catch (DuplicateFileNameException)
            {
                // Race loser — try the next suffix.
            }
        }

        throw new MediaNameExhaustedException(baseName.Value);
    }
}
