using AudioMam.Domain.Catalog.ValueObjects;
using AudioMam.Domain.Identity;

namespace AudioMam.Domain.Catalog;

/// <summary>
/// Aggregate root: a node in the storage folder tree. The tree is a set of Folder aggregates
/// linked by <see cref="ParentId"/> (other aggregates referenced by id, §III). Deletion is a
/// non-destructive soft-delete (FR-004).
/// </summary>
public sealed class Folder
{
    /// <summary>Maximum nesting depth (root = depth 1). Tightened from 10 to 3 in Sprint 8 (FR-017).</summary>
    public const int MaxDepth = 3;

    public FolderId Id { get; }
    public FolderName Name { get; private set; }
    public FolderId? ParentId { get; }
    public UserId OwnerId { get; }
    public bool IsPersonal { get; }
    public int Depth { get; }
    public bool IsDeleted { get; private set; }
    public DateTimeOffset? DeletedAt { get; private set; }

    private Folder(
        FolderId id, FolderName name, FolderId? parentId, UserId ownerId,
        bool isPersonal, int depth, bool isDeleted, DateTimeOffset? deletedAt)
    {
        Id = id;
        Name = name;
        ParentId = parentId;
        OwnerId = ownerId;
        IsPersonal = isPersonal;
        Depth = depth;
        IsDeleted = isDeleted;
        DeletedAt = deletedAt;
    }

    /// <summary>Create a root folder (no parent), root or personal.</summary>
    public static Folder CreateRoot(FolderName name, UserId owner, bool isPersonal)
        => new(FolderId.New(), name, parentId: null, owner, isPersonal, depth: 1, isDeleted: false, deletedAt: null);

    /// <summary>Create a child under <paramref name="parent"/>; rejects nesting beyond <see cref="MaxDepth"/>.</summary>
    public static Folder CreateChild(Folder parent, FolderName name, UserId owner)
    {
        ArgumentNullException.ThrowIfNull(parent);

        var depth = parent.Depth + 1;
        if (depth > MaxDepth)
            throw new DomainException($"Folder nesting depth may not exceed {MaxDepth}.");

        return new Folder(FolderId.New(), name, parent.Id, owner, parent.IsPersonal, depth, isDeleted: false, deletedAt: null);
    }

    /// <summary>Rebuild a Folder from persisted state (Infrastructure rehydration only).</summary>
    public static Folder Reconstitute(
        FolderId id, FolderName name, FolderId? parentId, UserId ownerId,
        bool isPersonal, int depth, bool isDeleted, DateTimeOffset? deletedAt)
        => new(id, name, parentId, ownerId, isPersonal, depth, isDeleted, deletedAt);

    public void Rename(FolderName newName) => Name = newName;

    /// <summary>Soft-delete (recoverable) — subtree cascade is performed by the repository (FR-004).</summary>
    public void MarkDeleted(DateTimeOffset now)
    {
        IsDeleted = true;
        DeletedAt = now;
    }
}
