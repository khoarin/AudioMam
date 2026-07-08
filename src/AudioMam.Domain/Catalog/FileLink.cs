using AudioMam.Domain.Catalog.ValueObjects;
using AudioMam.Domain.Identity;

namespace AudioMam.Domain.Catalog;

/// <summary>
/// Entity: an appearance of a root file in an additional folder (Sprint 10, feature 017,
/// FR-007/FR-008). A link carries no descriptive or media data of its own — every read resolves
/// the root file at query time, so a link can never diverge. Links are hard-deleted (no soft
/// state): removed explicitly, by the move auto-replace, or with their containing folder's
/// cascade. Cross-aggregate rules (same-folder refusal, name reservation, live-root requirement,
/// trash blocking) are enforced by the Application use cases inside their transaction
/// (research D1/D2).
/// </summary>
public sealed class FileLink
{
    public LinkId Id { get; }
    public FileId FileId { get; }
    public FolderId FolderId { get; }
    public DateTimeOffset CreatedAt { get; }
    public UserId CreatedBy { get; }

    private FileLink(LinkId id, FileId fileId, FolderId folderId, DateTimeOffset createdAt, UserId createdBy)
    {
        Id = id;
        FileId = fileId;
        FolderId = folderId;
        CreatedAt = createdAt;
        CreatedBy = createdBy;
    }

    /// <summary>Create a new appearance of <paramref name="fileId"/> in <paramref name="folderId"/>.</summary>
    public static FileLink Create(FileId fileId, FolderId folderId, UserId createdBy, DateTimeOffset createdAt)
        => new(LinkId.New(), fileId, folderId, createdAt, createdBy);

    /// <summary>Rebuild from persisted state (Infrastructure rehydration only).</summary>
    public static FileLink Reconstitute(LinkId id, FileId fileId, FolderId folderId, DateTimeOffset createdAt, UserId createdBy)
        => new(id, fileId, folderId, createdAt, createdBy);
}
