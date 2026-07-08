using AudioMam.Application.Catalog;
using AudioMam.Domain.Catalog.Ports;
using AudioMam.Domain.Catalog.ValueObjects;

namespace AudioMam.Infrastructure.Media;

/// <summary>Configuration for the filesystem media store (bound from <c>Media:StorageRoot</c>).</summary>
public sealed record MediaStoreOptions(string StorageRoot);

/// <summary>
/// Filesystem <see cref="IMediaStore"/> adapter (research §1): uploads stream to
/// <c>{root}/tmp/{token}</c> with the byte limit enforced while copying (no buffering), then an
/// atomic <see cref="File.Move(string,string)"/> promotes the staging file to
/// <c>{root}/{first-2-hex}/{fileId}.bin</c>. Original bytes only — never transformed. All
/// cleanup paths are idempotent so failures leave no partial state (FR-012).
/// </summary>
public sealed class FileSystemMediaStore(MediaStoreOptions options) : IMediaStore
{
    private string TmpDir => Path.Combine(options.StorageRoot, "tmp");

    private string StagingPath(string token) => Path.Combine(TmpDir, $"{token}.part");

    private string BlobPath(FileId fileId) => Path.Combine(
        options.StorageRoot, fileId.Value.ToString("N")[..2], $"{fileId.Value:N}.bin");

    public async Task<MediaStagingHandle> StageAsync(Stream content, long maxBytes, CancellationToken ct)
    {
        Directory.CreateDirectory(TmpDir);
        var token = Guid.NewGuid().ToString("N");
        var path = StagingPath(token);
        long total = 0;
        try
        {
            await using var target = new FileStream(
                path, FileMode.CreateNew, FileAccess.Write, FileShare.None, 81920, useAsync: true);
            var buffer = new byte[81920];
            int n;
            while ((n = await content.ReadAsync(buffer, ct)) > 0)
            {
                total += n;
                if (total > maxBytes) throw new MediaTooLargeException(maxBytes);
                await target.WriteAsync(buffer.AsMemory(0, n), ct);
            }
        }
        catch
        {
            TryDelete(path);
            throw;
        }

        return new MediaStagingHandle(token, total);
    }

    public Task<Stream> OpenStagedAsync(MediaStagingHandle handle, CancellationToken ct)
        => Task.FromResult<Stream>(new FileStream(
            StagingPath(handle.Token), FileMode.Open, FileAccess.Read, FileShare.Read, 81920, useAsync: true));

    public Task CommitAsync(MediaStagingHandle handle, FileId fileId, CancellationToken ct)
    {
        var dest = BlobPath(fileId);
        Directory.CreateDirectory(Path.GetDirectoryName(dest)!);
        File.Move(StagingPath(handle.Token), dest);
        return Task.CompletedTask;
    }

    public Task DiscardAsync(MediaStagingHandle handle)
    {
        TryDelete(StagingPath(handle.Token));
        return Task.CompletedTask;
    }

    public Task<MediaBlob?> OpenReadAsync(FileId fileId, CancellationToken ct)
    {
        var path = BlobPath(fileId);
        if (!File.Exists(path)) return Task.FromResult<MediaBlob?>(null);
        var stream = new FileStream(
            path, FileMode.Open, FileAccess.Read, FileShare.Read, 81920, useAsync: true);
        return Task.FromResult<MediaBlob?>(new MediaBlob(stream, stream.Length));
    }

    public Task CopyAsync(FileId source, FileId target, CancellationToken ct)
    {
        var from = BlobPath(source);
        if (!File.Exists(from)) return Task.CompletedTask; // empty source → empty copy
        var to = BlobPath(target);
        Directory.CreateDirectory(Path.GetDirectoryName(to)!);
        File.Copy(from, to, overwrite: false);
        return Task.CompletedTask;
    }

    public Task DeleteAsync(FileId fileId, CancellationToken ct)
    {
        TryDelete(BlobPath(fileId));
        return Task.CompletedTask;
    }

    public Task<int> SweepOrphansAsync(TimeSpan olderThan, CancellationToken ct)
    {
        if (!Directory.Exists(TmpDir)) return Task.FromResult(0);
        var cutoff = DateTime.UtcNow - olderThan;
        var removed = 0;
        foreach (var file in Directory.GetFiles(TmpDir))
        {
            if (File.GetLastWriteTimeUtc(file) < cutoff)
            {
                TryDelete(file);
                removed++;
            }
        }
        return Task.FromResult(removed);
    }

    private static void TryDelete(string path)
    {
        try
        {
            if (File.Exists(path)) File.Delete(path);
        }
        catch (IOException)
        {
            // Idempotent best-effort cleanup; the startup sweep collects stragglers.
        }
    }
}
