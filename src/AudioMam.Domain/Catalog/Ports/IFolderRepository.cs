using AudioMam.Domain.Catalog.ValueObjects;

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

    Task AddAsync(Folder folder, CancellationToken ct);

    /// <summary>Soft-delete the folder and all descendant folders/files as one unit (FR-004).</summary>
    Task SoftDeleteSubtreeAsync(FolderId id, DateTimeOffset deletedAt, CancellationToken ct);
}
