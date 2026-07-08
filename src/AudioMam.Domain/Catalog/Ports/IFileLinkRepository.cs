using AudioMam.Domain.Catalog.ValueObjects;

namespace AudioMam.Domain.Catalog.Ports;

/// <summary>
/// Repository port for <see cref="FileLink"/> appearances (Sprint 10, feature 017). Implemented by
/// a Dapper adapter in Infrastructure. Links are hard rows — no soft-delete filtering applies. The
/// subtree queries back the folder-delete constraint (research D4); the shown-name query backs the
/// rename reservation across folders holding links to a root (research D2).
/// </summary>
public interface IFileLinkRepository
{
    Task<FileLink?> GetAsync(LinkId id, CancellationToken ct);

    /// <summary>The appearance of <paramref name="fileId"/> in <paramref name="folderId"/>, if any
    /// (drives the move auto-replace, 017 FR-004/FR-006).</summary>
    Task<FileLink?> FindAsync(FileId fileId, FolderId folderId, CancellationToken ct);

    /// <summary>True while any appearance of the file exists — such a root cannot be trashed
    /// (017 FR-010).</summary>
    Task<bool> HasAnyForFileAsync(FileId fileId, CancellationToken ct);

    /// <summary>True if any live file INSIDE the folder's subtree has a link OUTSIDE the subtree —
    /// deleting the folder would break those links, so the delete is refused (research D4).</summary>
    Task<bool> HasLinksOutsideSubtreeAsync(FolderId subtreeRoot, CancellationToken ct);

    /// <summary>True if renaming the root to <paramref name="comparisonKey"/> would clash with a
    /// live shown-name in any folder currently holding a link to it (research D2).</summary>
    Task<bool> HasShownNameCollisionInLinkFoldersAsync(FileId rootId, string comparisonKey, CancellationToken ct);

    /// <summary>Throws DuplicateLinkException when the (file, folder) appearance already exists.</summary>
    Task AddAsync(FileLink link, CancellationToken ct);

    Task RemoveAsync(LinkId id, CancellationToken ct);

    /// <summary>Hard-delete every link whose containing folder lies inside the subtree — invoked by
    /// the folder-delete cascade after the outward-link check (research D4).</summary>
    Task RemoveInsideSubtreeAsync(FolderId subtreeRoot, CancellationToken ct);
}
