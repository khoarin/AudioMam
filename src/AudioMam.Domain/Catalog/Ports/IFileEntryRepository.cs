using AudioMam.Domain.Catalog.ValueObjects;

namespace AudioMam.Domain.Catalog.Ports;

/// <summary>
/// Repository port for the <see cref="FileEntry"/> aggregate (§VII). Implemented by a Dapper
/// adapter in Infrastructure. Reads exclude soft-deleted rows. Create-and-read only this sprint.
/// </summary>
public interface IFileEntryRepository
{
    Task<FileEntry?> GetAsync(FileId id, CancellationToken ct);

    /// <summary>True if a live file in <paramref name="folderId"/> matches the case-insensitive,
    /// NFC-normalized <paramref name="comparisonKey"/> (FR-003).</summary>
    Task<bool> ExistsWithNameAsync(FolderId folderId, string comparisonKey, CancellationToken ct);

    Task AddAsync(FileEntry file, CancellationToken ct);
}
