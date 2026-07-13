using AudioMam.Domain.Editor.ValueObjects;
using AudioMam.Domain.Identity;

namespace AudioMam.Domain.Editor.Ports;

/// <summary>
/// Append-only history port for a saved edit (feature 029 US2). Declared in Domain; Dapper adapter in
/// Infrastructure. Records watch-folder export events on the edit itself (not its source files).
/// Owner-scoped like the rest of the Editor context (FR-016). Rides the shared unit of work — the
/// caller commits via <c>IUnitOfWork.SaveChangesAsync</c> so the audit lands with its export.
/// </summary>
public interface IEditHistoryRepository
{
    Task AppendAsync(EditHistoryEntry entry, CancellationToken ct);

    /// <summary>The edit's history, most-recent first (owner-scoped).</summary>
    Task<IReadOnlyList<EditHistoryEntry>> ListAsync(UserId owner, EditId editId, CancellationToken ct);
}
