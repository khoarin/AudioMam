using AudioMam.Domain.Catalog.ValueObjects;

namespace AudioMam.Domain.Catalog.Ports;

/// <summary>
/// Append-only store for <see cref="FileHistoryEntry"/> (feature 018 FR-007..FR-010). Appends
/// MUST run inside the same transaction/unit of work as the change they describe (research §2) —
/// no change without its entry (SC-002). There is deliberately no update or delete surface.
/// </summary>
public interface IFileHistoryRepository
{
    Task AppendAsync(FileHistoryEntry entry, CancellationToken ct);

    /// <summary>The file's full history, newest first (FR-009).</summary>
    Task<IReadOnlyList<FileHistoryEntry>> ListByFileAsync(FileId fileId, CancellationToken ct);
}
