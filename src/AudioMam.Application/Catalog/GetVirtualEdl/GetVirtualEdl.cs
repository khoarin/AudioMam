using AudioMam.Application.Abstractions;
using AudioMam.Domain.Catalog;
using AudioMam.Domain.Catalog.Ports;
using AudioMam.Domain.Catalog.ValueObjects;
using AudioMam.Domain.Identity;

namespace AudioMam.Application.Catalog.GetVirtualEdl;

public sealed record GetVirtualEdlQuery(Guid FileId, Guid ActorId);

/// <summary>The stored envelope, verbatim — the editor reopens it (upgrade chain runs client-side).</summary>
public sealed record VirtualEdlDto(string Document);

/// <summary>
/// Sprint 22 US4 (FR-012): fetch a virtual EDL file's document for reopening in the editor.
/// Read-scoped like the media stream; a non-EDL target is a 409-class refusal (the surface exists,
/// the file just is not virtual).
/// </summary>
public sealed class GetVirtualEdlHandler(
    IFileEntryRepository files,
    IFolderRepository folders,
    IFolderAccessEvaluator access,
    IFileEdlRepository edl)
{
    public async Task<VirtualEdlDto> ExecuteAsync(GetVirtualEdlQuery query, CancellationToken ct)
    {
        var file = await files.GetAsync(new FileId(query.FileId), ct)
                   ?? throw new FileEntryNotFoundException(query.FileId);
        if (file.IsDeleted) throw new FileEntryNotFoundException(query.FileId);

        var actor = new UserId(query.ActorId);
        if (actor != file.OwnerId)
        {
            var folder = await folders.GetAsync(file.FolderId, ct)
                         ?? throw new FileEntryNotFoundException(query.FileId);
            var rights = await access.GetEffectiveRightsAsync(actor, folder, ct);
            if (!rights.Contains(AccessRight.Browse) || !rights.Contains(AccessRight.Read))
                throw new FileEntryNotFoundException(query.FileId);
        }

        if (file.Kind != FileKind.Edl) throw new NotAnEdlFileException(query.FileId);
        var document = await edl.GetDocumentAsync(file.Id, ct)
                       ?? throw new NotAnEdlFileException(query.FileId);
        return new VirtualEdlDto(document.Json);
    }
}
