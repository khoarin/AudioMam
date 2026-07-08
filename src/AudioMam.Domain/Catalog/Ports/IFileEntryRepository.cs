using AudioMam.Domain.Catalog.ValueObjects;

namespace AudioMam.Domain.Catalog.Ports;

/// <summary>
/// Repository port for the <see cref="FileEntry"/> aggregate (§VII). Implemented by a Dapper
/// adapter in Infrastructure. Reads exclude soft-deleted rows unless stated otherwise; since
/// Sprint 10 the aggregate also updates (rename/move/trash/restore, feature 017).
/// </summary>
public interface IFileEntryRepository
{
    Task<FileEntry?> GetAsync(FileId id, CancellationToken ct);

    /// <summary>Like <see cref="GetAsync"/> but including trashed entries — the restore use case
    /// must load what it un-deletes (017 FR-011).</summary>
    Task<FileEntry?> GetIncludingDeletedAsync(FileId id, CancellationToken ct);

    /// <summary>True if a live file in <paramref name="folderId"/> matches the case-insensitive,
    /// NFC-normalized <paramref name="comparisonKey"/> (FR-003).</summary>
    Task<bool> ExistsWithNameAsync(FolderId folderId, string comparisonKey, CancellationToken ct);

    /// <summary>True if <paramref name="comparisonKey"/> is occupied in the folder by EITHER a live
    /// file name OR a link's shown (root) name — the one uniqueness domain of 017 FR-006
    /// (research D2).</summary>
    Task<bool> ExistsShownNameAsync(FolderId folderId, string comparisonKey, CancellationToken ct);

    Task AddAsync(FileEntry file, CancellationToken ct);

    /// <summary>Persist a lifecycle mutation (rename / move / trash / restore). A name collision
    /// surfaces as DuplicateFileNameException via the partial unique index backstop.</summary>
    Task UpdateAsync(FileEntry file, CancellationToken ct);

    /// <summary>Persist an AM metadata save (feature 018 FR-002/FR-003): the descriptive fields
    /// (title, group, category, description, author, editor, source, language, air time) and the
    /// file's status, plus the keyword set replaced atomically, in the ambient transaction.</summary>
    Task UpdateMetadataAsync(FileEntry file, CancellationToken ct);
}
