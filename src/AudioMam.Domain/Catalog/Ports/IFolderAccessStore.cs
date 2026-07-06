using AudioMam.Domain.Catalog.ValueObjects;

namespace AudioMam.Domain.Catalog.Ports;

/// <summary>Read port over per-folder access grants (FR-011).</summary>
public interface IFolderAccessReader
{
    /// <summary>The folder's own explicit grants (empty when it inherits).</summary>
    Task<IReadOnlyCollection<AccessGrant>> GetGrantsAsync(FolderId folder, CancellationToken ct);

    /// <summary>Explicit grant sets ordered from the folder up to the root — the policy's
    /// evaluation input (first non-empty level decides, research §4).</summary>
    Task<IReadOnlyList<IReadOnlyCollection<AccessGrant>>> GetGrantsChainAsync(FolderId folder, CancellationToken ct);
}

/// <summary>Write port: the owner replaces a folder's full grant set atomically (clarification 1).</summary>
public interface IFolderAccessWriter
{
    Task ReplaceAsync(FolderId folder, IReadOnlyCollection<AccessGrant> grants, CancellationToken ct);
}
