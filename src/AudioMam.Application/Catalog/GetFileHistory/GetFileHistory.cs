using AudioMam.Application.Abstractions;
using AudioMam.Domain.Catalog.Ports;
using AudioMam.Domain.Catalog.ValueObjects;
using AudioMam.Domain.Identity;

namespace AudioMam.Application.Catalog.GetFileHistory;

public sealed record GetFileHistoryQuery(Guid FileId, Guid ActorId);

/// <summary>
/// The file's history, newest first (feature 018 US3, FR-009/FR-010). Visibility: the owner
/// always reads it; otherwise a LIVE file requires the read right (like its details) and a
/// TRASHED file requires the delete right on the original folder — the 017 trash-visibility
/// rule. Missing, unreadable, or invisible targets all answer not-found (no existence leak).
/// </summary>
public sealed class GetFileHistoryHandler(
    IFileEntryRepository files,
    IFolderRepository folders,
    IFolderAccessEvaluator access,
    IFileHistoryReader history)
{
    public async Task<IReadOnlyList<FileHistoryEntryDto>> ExecuteAsync(GetFileHistoryQuery query, CancellationToken ct)
    {
        var file = await files.GetIncludingDeletedAsync(new FileId(query.FileId), ct)
                   ?? throw new FileEntryNotFoundException(query.FileId);

        var actor = new UserId(query.ActorId);
        if (actor != file.OwnerId)
        {
            var folder = await folders.GetAsync(file.FolderId, ct)
                         ?? throw new FileEntryNotFoundException(query.FileId);
            var rights = await access.GetEffectiveRightsAsync(actor, folder, ct);
            var required = file.IsDeleted ? AccessRight.Delete : AccessRight.Read;
            if (!rights.Contains(required))
                throw new FileEntryNotFoundException(query.FileId);
        }

        return await history.ListAsync(file.Id.Value, ct);
    }
}
