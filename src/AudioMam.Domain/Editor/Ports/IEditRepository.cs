using AudioMam.Domain.Editor.ValueObjects;
using AudioMam.Domain.Identity;

namespace AudioMam.Domain.Editor.Ports;

/// <summary>
/// Repository port for the <see cref="Edit"/> aggregate (Sprint 15, feature 023). Declared in Domain,
/// Dapper adapter in Infrastructure. Every operation is owner-scoped — an edit is never visible to
/// another user (FR-016). Ordinary PostgreSQL persistence.
/// </summary>
public interface IEditRepository
{
    Task<Edit?> GetAsync(UserId owner, EditId id, CancellationToken ct);

    /// <summary>The owner's edits, most-recently-updated first (the saved-edits list, FR-014).</summary>
    Task<IReadOnlyList<Edit>> ListAsync(UserId owner, CancellationToken ct);

    Task<int> CountAsync(UserId owner, CancellationToken ct);

    /// <summary>The owner's edit matching the case-insensitive <paramref name="comparisonKey"/>, or
    /// null — used to upsert on save (FR-012).</summary>
    Task<Edit?> FindByNameAsync(UserId owner, string comparisonKey, CancellationToken ct);

    /// <summary>True if a DIFFERENT edit of this owner already uses the name (rename collision).</summary>
    Task<bool> ExistsWithNameAsync(UserId owner, string comparisonKey, EditId excludeId, CancellationToken ct);

    Task AddAsync(Edit edit, CancellationToken ct);

    Task UpdateAsync(Edit edit, CancellationToken ct);

    Task DeleteAsync(UserId owner, EditId id, CancellationToken ct);
}
