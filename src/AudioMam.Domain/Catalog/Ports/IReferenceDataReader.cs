using AudioMam.Domain.Catalog.ValueObjects;
using AudioMam.Domain.Identity;

namespace AudioMam.Domain.Catalog.Ports;

/// <summary>
/// Read port over the reference data file metadata points at (groups, categories, statuses) —
/// existence checks for referential integrity (FR-010) and the seeded defaults applied at file
/// creation (FR-002/FR-007..FR-009). Statuses are a fixed, system-defined set (clarification 3).
/// </summary>
public interface IReferenceDataReader
{
    Task<bool> GroupExistsAsync(GroupId id, CancellationToken ct);

    Task<bool> CategoryExistsAsync(CategoryId id, CancellationToken ct);

    Task<bool> StatusExistsAsync(StatusId id, CancellationToken ct);

    /// <summary>The user's primary group (file-creation default, FR-007); null when the user has none.</summary>
    Task<GroupId?> GetPrimaryGroupAsync(UserId user, CancellationToken ct);

    /// <summary>The seeded system "Uncategorized" node (file-creation default, FR-008).</summary>
    Task<CategoryId> GetDefaultCategoryAsync(CancellationToken ct);

    /// <summary>The designated initial status (file-creation default, FR-009).</summary>
    Task<StatusId> GetInitialStatusAsync(CancellationToken ct);

    /// <summary>The full fixed status set (FR-009) — listable, never user-manageable this sprint.</summary>
    Task<IReadOnlyList<Status>> ListStatusesAsync(CancellationToken ct);

    /// <summary>One status with its full definition (incl. <c>IsProtected</c>, feature 018
    /// FR-005/FR-006); null when the id does not resolve.</summary>
    Task<Status?> GetStatusAsync(StatusId id, CancellationToken ct);
}
