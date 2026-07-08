namespace AudioMam.Domain.Catalog.Ports;

/// <summary>
/// Port: writes an export as a media + XML sidecar PAIR into the configured watch-folder
/// drop-folder (feature 019 US2, research §3). Writes are atomic from a downstream watcher's
/// view — a partial or failed write leaves no lone or truncated artifact (FR-005) — and never
/// overwrite (the caller supplies a unique base name). The filesystem lives only in the adapter.
/// </summary>
public interface IWatchFolderExportStore
{
    /// <summary>Verify the drop-folder is configured, reachable, and writable — checked BEFORE
    /// transcoding so an unavailable sink fails cheaply. Throws the Application layer's
    /// sink-unavailable rejection otherwise.</summary>
    Task EnsureWritableAsync(CancellationToken ct);

    /// <summary>Atomically write the media (from <paramref name="media"/>, with
    /// <paramref name="mediaExtension"/>) and the <paramref name="xml"/> sidecar under
    /// <paramref name="baseName"/> — staged then promoted, XML LAST so a watcher never sees the
    /// sidecar before its media.</summary>
    Task WritePairAsync(
        string baseName, Stream media, string mediaExtension, string xml, CancellationToken ct);
}
