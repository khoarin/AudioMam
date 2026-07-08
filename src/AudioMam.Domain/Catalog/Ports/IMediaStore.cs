using AudioMam.Domain.Catalog.ValueObjects;

namespace AudioMam.Domain.Catalog.Ports;

/// <summary>Opaque reference to a staged (not yet committed) upload. The adapter resolves the
/// token to its staging location; callers never see paths.</summary>
public sealed record MediaStagingHandle(string Token, long Length);

/// <summary>A readable media blob: the stored original bytes plus their length (for
/// Content-Length / Range math). The caller owns and disposes the stream.</summary>
public sealed record MediaBlob(Stream Content, long Length);

/// <summary>
/// Port: durable storage of original media bytes, one blob per file entry (research §1).
/// Uploads stage first and are committed with an atomic move only after the catalog
/// transaction succeeds — any failure path discards the staging so no partial state remains
/// (FR-012). Blobs are the imported source preserved unaltered (spec clarification).
/// </summary>
public interface IMediaStore
{
    /// <summary>Streams <paramref name="content"/> to staging. Enforces the byte limit while
    /// copying (throws the too-large rejection once exceeded, without buffering the body).</summary>
    Task<MediaStagingHandle> StageAsync(Stream content, long maxBytes, CancellationToken ct);

    /// <summary>Opens the staged bytes for parsing (seekable read stream).</summary>
    Task<Stream> OpenStagedAsync(MediaStagingHandle handle, CancellationToken ct);

    /// <summary>Atomically promotes the staged bytes to the blob location for
    /// <paramref name="fileId"/>. After this returns, <see cref="OpenReadAsync"/> serves it.</summary>
    Task CommitAsync(MediaStagingHandle handle, FileId fileId, CancellationToken ct);

    /// <summary>Removes a staged upload (failure/abort path). Idempotent.</summary>
    Task DiscardAsync(MediaStagingHandle handle);

    /// <summary>Opens the stored blob, or null when the entry has no media.</summary>
    Task<MediaBlob?> OpenReadAsync(FileId fileId, CancellationToken ct);

    /// <summary>Duplicates the committed blob of <paramref name="source"/> to a new blob for
    /// <paramref name="target"/> (Sprint 10 full copy, feature 017 FR-005) — a byte-identical
    /// independent copy so the copy previews exactly like its source. No-op when the source has
    /// no blob (an empty entry copies to another empty entry).</summary>
    Task CopyAsync(FileId source, FileId target, CancellationToken ct);

    /// <summary>Deletes a committed blob (compensation when the commit's sibling row insert
    /// ultimately fails). Idempotent.</summary>
    Task DeleteAsync(FileId fileId, CancellationToken ct);

    /// <summary>Removes staging leftovers older than <paramref name="olderThan"/> (startup
    /// sweep, research §1). Returns the number of files removed.</summary>
    Task<int> SweepOrphansAsync(TimeSpan olderThan, CancellationToken ct);
}
