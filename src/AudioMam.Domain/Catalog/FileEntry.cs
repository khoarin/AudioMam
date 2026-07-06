using AudioMam.Domain.Catalog.ValueObjects;
using AudioMam.Domain.Identity;

namespace AudioMam.Domain.Catalog;

/// <summary>
/// Aggregate root: the catalog record for an audio asset (Sprint 8, FR-001/FR-002). Belongs to
/// exactly one folder (referenced by id, §III) and carries descriptive metadata; the audio media
/// itself arrives with import (Sprint 9). Create-and-read only this sprint — no update behavior
/// (clarification 2); soft-deletion happens via the containing folder's cascade (FR-005).
/// </summary>
public sealed class FileEntry
{
    public FileId Id { get; }
    public FolderId FolderId { get; }
    public FileName Name { get; }
    public FileTitle? Title { get; }
    public UserId OwnerId { get; }
    public GroupId GroupId { get; }
    public CategoryId CategoryId { get; }
    public StatusId StatusId { get; }
    public bool IsDeleted { get; private set; }
    public DateTimeOffset? DeletedAt { get; private set; }

    private FileEntry(
        FileId id, FolderId folderId, FileName name, FileTitle? title, UserId ownerId,
        GroupId groupId, CategoryId categoryId, StatusId statusId,
        bool isDeleted, DateTimeOffset? deletedAt)
    {
        Id = id;
        FolderId = folderId;
        Name = name;
        Title = title;
        OwnerId = ownerId;
        GroupId = groupId;
        CategoryId = categoryId;
        StatusId = statusId;
        IsDeleted = isDeleted;
        DeletedAt = deletedAt;
    }

    /// <summary>Create a live file entry. The caller (use case) resolves defaults for group /
    /// category / status and validates the references exist (FR-002/FR-010); name uniqueness
    /// within the folder is re-checked at the repository/DB boundary (FR-003).</summary>
    public static FileEntry Create(
        FolderId folderId, FileName name, UserId owner, FileTitle? title,
        GroupId group, CategoryId category, StatusId status)
        => new(FileId.New(), folderId, name, title, owner, group, category, status,
            isDeleted: false, deletedAt: null);

    /// <summary>Rebuild from persisted state (Infrastructure rehydration only).</summary>
    public static FileEntry Reconstitute(
        FileId id, FolderId folderId, FileName name, FileTitle? title, UserId ownerId,
        GroupId groupId, CategoryId categoryId, StatusId statusId,
        bool isDeleted, DateTimeOffset? deletedAt)
        => new(id, folderId, name, title, ownerId, groupId, categoryId, statusId, isDeleted, deletedAt);

    /// <summary>Soft-delete (recoverable) — invoked by the folder-delete cascade (FR-005).</summary>
    public void MarkDeleted(DateTimeOffset now)
    {
        IsDeleted = true;
        DeletedAt = now;
    }
}
