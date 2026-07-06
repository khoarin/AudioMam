using AudioMam.Domain.Catalog.ValueObjects;

namespace AudioMam.Domain.Catalog.Ports;

/// <summary>Repository port for the <see cref="Category"/> aggregate (§VII). Hard reference data —
/// no soft-delete; the use case guards deletion (FR-010).</summary>
public interface ICategoryRepository
{
    Task<Category?> GetAsync(CategoryId id, CancellationToken ct);

    /// <summary>True if a sibling under <paramref name="parentId"/> (null = taxonomy roots) matches
    /// the case-insensitive, NFC-normalized <paramref name="comparisonKey"/> (FR-008).</summary>
    Task<bool> ExistsWithNameAsync(CategoryId? parentId, string comparisonKey, CancellationToken ct);

    Task<bool> HasChildrenAsync(CategoryId id, CancellationToken ct);

    /// <summary>True while at least one live (non-deleted) file entry references the node (FR-010).</summary>
    Task<bool> IsReferencedByLiveFilesAsync(CategoryId id, CancellationToken ct);

    Task<IReadOnlyList<Category>> GetAllAsync(CancellationToken ct);

    Task AddAsync(Category category, CancellationToken ct);

    Task UpdateAsync(Category category, CancellationToken ct);

    Task DeleteAsync(CategoryId id, CancellationToken ct);
}
