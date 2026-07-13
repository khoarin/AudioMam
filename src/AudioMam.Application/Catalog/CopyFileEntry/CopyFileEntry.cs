using AudioMam.Application.Abstractions;
using AudioMam.Application.Catalog.Mapping;
using AudioMam.Domain.Catalog;
using AudioMam.Domain.Catalog.Ports;
using AudioMam.Domain.Catalog.ValueObjects;
using AudioMam.Domain.Identity;

namespace AudioMam.Application.Catalog.CopyFileEntry;

public enum CopyMode { Full, MetadataOnly }

public sealed record CopyFileEntryCommand(Guid FileId, Guid TargetFolderId, CopyMode Mode, Guid ActorId);

/// <summary>
/// Copies a file into a folder (feature 017 US4, FR-005): a new independent entry carrying the
/// source's title, group, and category, reset to the designated initial status, owned by the
/// copier. Full mode duplicates the audio (byte-identical blob + media row); metadata-only leaves
/// it empty. Rights (clarified mapping): read on the source folder + write on the destination.
/// A name collision in the destination is resolved by the documented rule — insert " (n)" before
/// the final extension, first free n ≥ 2 — considering both live file names and link shown-names
/// (research D5).
/// </summary>
public sealed class CopyFileEntryHandler(
    IFileEntryRepository files,
    IFileMediaRepository media,
    IMediaStore mediaStore,
    IFolderRepository folders,
    IReferenceDataReader references,
    IFolderAccessEvaluator access,
    IFileEdlRepository edl,
    IFileHistoryRepository history,
    IUnitOfWork uow,
    TimeProvider clock)
{
    private const int MaxSuffix = 99;

    public async Task<FileDto> ExecuteAsync(CopyFileEntryCommand cmd, CancellationToken ct)
    {
        var source = await files.GetAsync(new FileId(cmd.FileId), ct)
                     ?? throw new FileEntryNotFoundException(cmd.FileId);

        var actor = new UserId(cmd.ActorId);
        if (actor != source.OwnerId)
        {
            var sourceFolder = await folders.GetAsync(source.FolderId, ct)
                               ?? throw new FileEntryNotFoundException(cmd.FileId);
            var sourceRights = await access.GetEffectiveRightsAsync(actor, sourceFolder, ct);
            // Copying reads the source; a denied read answers not-found (never reveal existence),
            // matching GetFileEntry — unlike a write/destination denial, which is a visible 403.
            if (!sourceRights.Contains(AccessRight.Read))
                throw new FileEntryNotFoundException(cmd.FileId);
        }

        var target = await folders.GetAsync(new FolderId(cmd.TargetFolderId), ct)
                     ?? throw new FolderNotFoundException(cmd.TargetFolderId);
        var targetRights = await access.GetEffectiveRightsAsync(actor, target, ct);
        if (!targetRights.Contains(AccessRight.Browse))
            throw new FolderNotFoundException(cmd.TargetFolderId);
        if (!targetRights.Contains(AccessRight.Write))
            throw new AccessDeniedException(target.Id.Value);

        var freeName = await DeriveFreeNameAsync(target.Id, source.Name, ct);
        var initialStatus = await references.GetInitialStatusAsync(ct);
        var includeMedia = cmd.Mode == CopyMode.Full && source.Media is not null;

        var copy = FileEntry.CopyFrom(source, target.Id, freeName, actor, initialStatus, includeMedia);

        await files.AddAsync(copy, ct);
        // Feature 018 FR-012: the copy's history starts at its own creation — nothing inherited;
        // the source id is recorded for traceability.
        await history.AppendAsync(
            FileHistoryEntry.Created(copy.Id, actor, clock.GetUtcNow(), copiedFrom: source.Id), ct);
        if (includeMedia)
        {
            await media.AddAsync(copy.Id, source.Media!, actor, ct);
            // Duplicate the bytes before the transaction commits (mirrors import's stage→commit
            // ordering); a failed copy leaves no catalog row.
            await mediaStore.CopyAsync(source.Id, copy.Id, ct);
        }

        // Feature 032 US4 (data-model §4.1): a virtual EDL copy carries its document + references.
        if (source.Kind == FileKind.Edl)
            await edl.CopyAsync(source.Id, copy.Id, clock.GetUtcNow(), ct);

        await uow.SaveChangesAsync(ct);
        return copy.ToDto();
    }

    /// <summary>The source's name if free, else "name (n).ext" for the first free n ≥ 2. The
    /// suffix is inserted before the final extension; extensionless names get " (n)" appended.</summary>
    private async Task<FileName> DeriveFreeNameAsync(FolderId folder, FileName source, CancellationToken ct)
    {
        if (!await files.ExistsShownNameAsync(folder, source.ComparisonKey, ct))
            return source;

        var value = source.Value;
        var dot = value.LastIndexOf('.');
        var stem = dot > 0 ? value[..dot] : value;
        var ext = dot > 0 ? value[dot..] : string.Empty;

        for (var n = 2; n <= MaxSuffix; n++)
        {
            var candidate = FileName.Create($"{stem} ({n}){ext}");
            if (!await files.ExistsShownNameAsync(folder, candidate.ComparisonKey, ct))
                return candidate;
        }

        throw new MediaNameExhaustedException(source.Value);
    }
}
