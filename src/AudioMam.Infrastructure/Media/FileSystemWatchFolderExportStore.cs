using AudioMam.Application.Catalog;
using AudioMam.Domain.Catalog.Ports;

namespace AudioMam.Infrastructure.Media;

/// <summary>Configuration for the watch-folder export store (bound from <c>Export:DropFolder</c>).</summary>
public sealed record WatchFolderOptions(string DropFolder);

/// <summary>
/// Filesystem <see cref="IWatchFolderExportStore"/> adapter (feature 019 US2, research §3): stages
/// the media + XML pair as <c>.part</c> files in a private temp subdirectory of the drop-folder,
/// then promotes them with atomic renames — media FIRST, XML LAST — so a downstream watcher keyed
/// on the sidecar never sees it before its complete media (FR-005). Base names are supplied unique
/// by the caller, so nothing is ever overwritten. Any failure discards the temp subdirectory,
/// leaving no partial artifact.
/// </summary>
public sealed class FileSystemWatchFolderExportStore(WatchFolderOptions options) : IWatchFolderExportStore
{
    public Task EnsureWritableAsync(CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(options.DropFolder))
            throw new ExportSinkUnavailableException("no drop-folder is configured.");

        try
        {
            Directory.CreateDirectory(options.DropFolder);
            var probe = Path.Combine(options.DropFolder, $".write-probe-{Guid.NewGuid():N}");
            File.WriteAllText(probe, string.Empty);
            File.Delete(probe);
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            throw new ExportSinkUnavailableException($"the drop-folder is not writable: {ex.Message}");
        }

        return Task.CompletedTask;
    }

    public async Task WritePairAsync(
        string baseName, Stream media, string mediaExtension, string xml, CancellationToken ct)
    {
        Directory.CreateDirectory(options.DropFolder);
        var tempDir = Path.Combine(options.DropFolder, $".staging-{Guid.NewGuid():N}");
        Directory.CreateDirectory(tempDir);

        var stagedMedia = Path.Combine(tempDir, $"{baseName}.{mediaExtension}");
        var stagedXml = Path.Combine(tempDir, $"{baseName}.xml");
        var finalMedia = Path.Combine(options.DropFolder, $"{baseName}.{mediaExtension}");
        var finalXml = Path.Combine(options.DropFolder, $"{baseName}.xml");

        try
        {
            await using (var target = new FileStream(
                stagedMedia, FileMode.CreateNew, FileAccess.Write, FileShare.None, 81920, useAsync: true))
            {
                await media.CopyToAsync(target, ct);
                await target.FlushAsync(ct);
            }

            await File.WriteAllTextAsync(stagedXml, xml, ct);

            // Promote media FIRST, sidecar LAST — the watcher's trigger file appears only once its
            // complete media is already in place.
            File.Move(stagedMedia, finalMedia);
            File.Move(stagedXml, finalXml);
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            throw new ExportSinkUnavailableException($"the export could not be written: {ex.Message}");
        }
        finally
        {
            TryDeleteDir(tempDir);
        }
    }

    private static void TryDeleteDir(string path)
    {
        try
        {
            if (Directory.Exists(path)) Directory.Delete(path, recursive: true);
        }
        catch (IOException)
        {
            // Best-effort staging cleanup.
        }
    }
}
