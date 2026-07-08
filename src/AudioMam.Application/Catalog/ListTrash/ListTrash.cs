using AudioMam.Application.Abstractions;
using AudioMam.Domain.Catalog.Ports;
using AudioMam.Domain.Catalog.ValueObjects;
using AudioMam.Domain.Identity;

namespace AudioMam.Application.Catalog.ListTrash;

public sealed record ListTrashQuery(Guid ActorId);

/// <summary>
/// Lists the trashed files the actor may see (feature 017 US3, FR-011): the file's owner always,
/// otherwise anyone holding the delete right on its (live) original folder — the same right that
/// governs trashing and restore. Cascade-deleted files whose folder is gone are visible only to
/// their owner (grants on a deleted folder are not evaluated).
/// </summary>
public sealed class ListTrashHandler(
    ITrashReader trash, IFolderRepository folders, IFolderAccessEvaluator access)
{
    public async Task<IReadOnlyList<Catalog.TrashEntryDto>> ExecuteAsync(ListTrashQuery query, CancellationToken ct)
    {
        var actor = new UserId(query.ActorId);
        var visible = new List<Catalog.TrashEntryDto>();

        foreach (var listing in await trash.ListAllAsync(ct))
        {
            if (new UserId(listing.OwnerId) != actor)
            {
                if (!listing.OriginalFolderLive)
                    continue; // only the owner sees a file whose folder is also deleted
                var folder = await folders.GetAsync(new FolderId(listing.OriginalFolderId), ct);
                if (folder is null)
                    continue;
                var rights = await access.GetEffectiveRightsAsync(actor, folder, ct);
                if (!rights.Contains(AccessRight.Delete))
                    continue;
            }

            visible.Add(new Catalog.TrashEntryDto(
                listing.FileId, listing.Name, listing.Title, listing.OriginalFolderId,
                listing.OriginalFolderName, listing.DeletedAt, listing.HasMedia));
        }

        return visible;
    }
}
