using AudioMam.Domain.Catalog.ValueObjects;

namespace AudioMam.Domain.Catalog;

/// <summary>
/// Aggregate root: a node in the hierarchical classification taxonomy (FR-008) — distinct from
/// the storage folder tree; a file references exactly one node. Hard reference data (no
/// soft-delete); deletion is refused while the node has children or live file references
/// (enforced by the use case, FR-010). The seeded "Uncategorized" node is a protected system node.
/// </summary>
public sealed class Category
{
    /// <summary>Maximum taxonomy nesting depth (root = depth 1). The taxonomy keeps its own
    /// ≤10 bound — folders are ≤3 (FR-017).</summary>
    public const int MaxDepth = 10;

    public CategoryId Id { get; }
    public CategoryName Name { get; private set; }
    public CategoryId? ParentId { get; }
    public int Depth { get; }
    public bool IsSystem { get; }

    private Category(CategoryId id, CategoryName name, CategoryId? parentId, int depth, bool isSystem)
    {
        Id = id;
        Name = name;
        ParentId = parentId;
        Depth = depth;
        IsSystem = isSystem;
    }

    public static Category CreateRoot(CategoryName name)
        => new(CategoryId.New(), name, parentId: null, depth: 1, isSystem: false);

    /// <summary>Create a child under <paramref name="parent"/>; rejects nesting beyond <see cref="MaxDepth"/>.</summary>
    public static Category CreateChild(Category parent, CategoryName name)
    {
        ArgumentNullException.ThrowIfNull(parent);

        var depth = parent.Depth + 1;
        if (depth > MaxDepth)
            throw new DomainException($"Category nesting depth may not exceed {MaxDepth}.");

        return new Category(CategoryId.New(), name, parent.Id, depth, isSystem: false);
    }

    /// <summary>Rebuild from persisted state (Infrastructure rehydration only).</summary>
    public static Category Reconstitute(
        CategoryId id, CategoryName name, CategoryId? parentId, int depth, bool isSystem)
        => new(id, name, parentId, depth, isSystem);

    public void Rename(CategoryName newName)
    {
        if (IsSystem)
            throw new DomainException("Category is a protected system node and cannot be renamed.");
        Name = newName;
    }
}
