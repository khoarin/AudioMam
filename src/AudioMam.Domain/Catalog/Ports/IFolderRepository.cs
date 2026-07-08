using AudioMam.Domain.Catalog.ValueObjects;
using AudioMam.Domain.Identity;

namespace AudioMam.Domain.Catalog.Ports;

/// <summary>
/// Repository port for the <see cref="Folder"/> aggregate (declared in the Domain, §VII).
/// Implemented by a Dapper adapter in Infrastructure. Queries exclude soft-deleted rows.
/// </summary>
public interface IFolderRepository
{
    Task<Folder?> GetAsync(FolderId id, CancellationToken ct);

    /// <summary>True if a non-deleted sibling under <paramref name="parentId"/> matches the
    /// case-insensitive, NFC-normalized <paramref name="comparisonKey"/> (FR-006).</summary>
    Task<bool> ExistsWithNameAsync(FolderId? parentId, string comparisonKey, CancellationToken ct);

    Task<IReadOnlyList<Folder>> GetChildrenAsync(FolderId parentId, CancellationToken ct);

    /// <summary>The owner's non-deleted root folders (parentId = null) — the tree's top level (FR-001).</summary>
    Task<IReadOnlyList<Folder>> GetRootsAsync(UserId owner, CancellationToken ct);

    /// <summary>Every non-deleted folder across the catalog (the single-tenant tree). Feature 021
    /// search enumerates these to compute the actor's browsable/readable scope; the caller filters
    /// by effective rights (search adds no new access).</summary>
    Task<IReadOnlyList<Folder>> GetAllAsync(CancellationToken ct);

    Task AddAsync(Folder folder, CancellationToken ct);

    /// <summary>Persist a mutated folder (Sprint 3: a rename — the only mutable field is the name).</summary>
    Task UpdateAsync(Folder folder, CancellationToken ct);

    /// <summary>Soft-delete the folder and all descendant folders/files as one unit (FR-004).</summary>
    Task SoftDeleteSubtreeAsync(FolderId id, DateTimeOffset deletedAt, CancellationToken ct);
}
