namespace AudioMam.Application.Abstractions;

/// <summary>
/// A trashed file as read from persistence, before permission filtering (Sprint 10 US3). Carries
/// the owner and the original-folder liveness the <c>ListTrash</c> use case needs to apply the
/// delete-right visibility rule; the public <see cref="AudioMam.Application.Catalog.TrashEntryDto"/>
/// drops those internal fields.
/// </summary>
public sealed record TrashListing(
    Guid FileId,
    string Name,
    string? Title,
    Guid OwnerId,
    Guid OriginalFolderId,
    string OriginalFolderName,
    bool OriginalFolderLive,
    DateTimeOffset DeletedAt,
    bool HasMedia);

/// <summary>Read-side port (CQRS read model) for the trash: every soft-deleted file with its
/// original folder, most-recently-trashed first. Visibility is decided in the use case.</summary>
public interface ITrashReader
{
    Task<IReadOnlyList<TrashListing>> ListAllAsync(CancellationToken ct);
}
