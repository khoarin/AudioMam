using AudioMam.Application.Abstractions;

namespace AudioMam.Infrastructure.Persistence;

/// <summary>
/// The PostgreSQL search backend needs no push indexing — the <c>V8</c> STORED generated columns
/// keep the projection current inside each catalog write (research §5). This no-op satisfies the
/// <see cref="IFileSearchIndexer"/> seam so the composition root stays uniform; a future
/// Elasticsearch adapter replaces it with a real indexer (feature 021, research §6).
/// </summary>
public sealed class NoOpFileSearchIndexer : IFileSearchIndexer
{
    public Task OnFileChangedAsync(Guid fileId, CancellationToken ct) => Task.CompletedTask;

    public Task OnFileRemovedAsync(Guid fileId, CancellationToken ct) => Task.CompletedTask;
}
