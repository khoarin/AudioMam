using AudioMam.Application.Abstractions;
using AudioMam.Application.Catalog.Mapping;
using AudioMam.Domain.Catalog.Ports;
using AudioMam.Domain.Catalog.ValueObjects;
using AudioMam.Domain.Identity;

namespace AudioMam.Application.Catalog.GetFileEntry;

public sealed record GetFileEntryQuery(Guid FileId, Guid ActorId);

/// <summary>Returns a file entry with its full metadata (US1). Missing, soft-deleted, or
/// unreadable entries all read as not-found (FR-013); the file's owner always reads it (FR-012).</summary>
public sealed class GetFileEntryHandler(
    IFileEntryRepository files, IFolderRepository folders, IFolderAccessEvaluator access)
{
    public async Task<FileDto> ExecuteAsync(GetFileEntryQuery query, CancellationToken ct)
    {
        var file = await files.GetAsync(new FileId(query.FileId), ct)
                   ?? throw new FileEntryNotFoundException(query.FileId);

        var actor = new UserId(query.ActorId);
        if (actor != file.OwnerId)
        {
            var folder = await folders.GetAsync(file.FolderId, ct)
                         ?? throw new FileEntryNotFoundException(query.FileId);
            var rights = await access.GetEffectiveRightsAsync(actor, folder, ct);
            if (!rights.Contains(AccessRight.Read))
                throw new FileEntryNotFoundException(query.FileId);
        }

        return file.ToDto();
    }
}
