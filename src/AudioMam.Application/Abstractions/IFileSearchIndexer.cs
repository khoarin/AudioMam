namespace AudioMam.Application.Abstractions;

/// <summary>
/// Optional projection seam for a push-indexed search backend (feature 021, research §6). The
/// PostgreSQL backend keeps its index current via STORED generated columns inside each write
/// transaction, so it binds a no-op adapter and nothing calls this. A future Elasticsearch adapter
/// implements it (driven by catalog domain events / an outbox) to maintain its own index and honor
/// the FR-011 freshness contract — without any change to Domain/Application/Api. This interface is
/// the second half of the swap seam (the first being <see cref="IFileSearchReader"/>).
/// </summary>
public interface IFileSearchIndexer
{
    /// <summary>A file entry was created or its searched metadata changed — (re)index it.</summary>
    Task OnFileChangedAsync(Guid fileId, CancellationToken ct);

    /// <summary>A file entry was trashed or hard-removed — drop it from the index.</summary>
    Task OnFileRemovedAsync(Guid fileId, CancellationToken ct);
}
